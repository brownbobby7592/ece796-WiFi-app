import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Buffer } from 'buffer';
import TcpSocket from 'react-native-tcp-socket';
import dgram from 'react-native-udp';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

type Protocol = 'TCP' | 'UDP';
type PanelKey = 'monitor' | 'analysis' | 'config';
type LogType = 'info' | 'success' | 'warn';

type AnalysisChartPoint = {
  x: number;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
  roll: number;
  pitch: number;
  yaw: number;
};

type ImuData = {
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
  roll: number;
  pitch: number;
  yaw: number;
};

type HistoryPoint = {
  id: number;
  timestamp: number;
  counter: number;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
  roll: number;
  pitch: number;
  yaw: number;
};

type LogEntry = {
  id: number;
  timestamp: string;
  message: string;
  type: LogType;
};

type SampleRatePoint = {
  timestampUs: number;
};

const initialImuData: ImuData = {
  ax: 0,
  ay: 0,
  az: 9.81,
  gx: 0,
  gy: 0,
  gz: 0,
  roll: 0,
  pitch: 0,
  yaw: 0,
};

const CONTROL_TCP_PORT = 3335;
const PACKET_SIZE = 33;
const PACKET_HEADER = [0xaa, 0xaa, 0xaa] as const;
const DEFAULT_ACCEL_M_S2_PER_LSB = (0.061 / 1000) * 9.80665;
const DEFAULT_GYRO_DPS_PER_LSB = 4.375 / 1000;
const ANALYSIS_CHART_HEIGHT = 180;
const ANALYSIS_VISIBLE_SAMPLES = 1200;
const MAX_HISTORY_POINTS = ANALYSIS_VISIBLE_SAMPLES;
const MAX_PENDING_HISTORY_POINTS = MAX_HISTORY_POINTS * 2;
const UI_UPDATE_INTERVAL_MS = 100;
const ANALYSIS_UI_UPDATE_INTERVAL_MS = 80;
const SAMPLE_RATE_WINDOW_US = 1_500_000;
const ACCEL_PLOT_RANGE = { min: -20, max: 20 };
const GYRO_PLOT_RANGE = { min: -250, max: 250 };
const ATTITUDE_PLOT_RANGE = { min: -180, max: 180 };

const panelConfig: { key: PanelKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'monitor', label: 'Monitor', icon: 'radio-outline' },
  { key: 'analysis', label: 'Analysis', icon: 'analytics-outline' },
  { key: 'config', label: 'Config', icon: 'settings-outline' },
];

function getTimestamp() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(
    now.getSeconds()
  ).padStart(2, '0')}`;
}

function formatValue(value: number) {
  return value.toFixed(2);
}

function safeNumber(value: number, fallback = 0) {
  return Number.isFinite(value) ? value : fallback;
}

function movingAverage(values: number[], windowSize: number) {
  const normalizedValues = values.map((value) => safeNumber(value, 0));

  if (windowSize <= 1 || normalizedValues.length < 3) {
    return normalizedValues;
  }

  const halfWindow = Math.floor(windowSize / 2);

  return normalizedValues.map((_, index) => {
    const start = Math.max(0, index - halfWindow);
    const end = Math.min(normalizedValues.length - 1, index + halfWindow);
    let sum = 0;
    let count = 0;

    for (let sampleIndex = start; sampleIndex <= end; sampleIndex += 1) {
      sum += normalizedValues[sampleIndex];
      count += 1;
    }

    return count > 0 ? sum / count : normalizedValues[index];
  });
}

function toPolylinePoints(values: number[], width: number, height: number, yDomain: [number, number]) {
  const normalizedValues = values.map((value) => safeNumber(value, 0));

  if (normalizedValues.length < 2) {
    return '';
  }

  const minValue = safeNumber(yDomain[0], -1);
  const maxValue = safeNumber(yDomain[1], 1);
  const range = maxValue - minValue || 1;
  const yPadding = 8;
  const drawableHeight = Math.max(1, height - yPadding * 2);

  return normalizedValues
    .map((value, index) => {
      const x = (index / (normalizedValues.length - 1)) * width;
      const clamped = Math.min(maxValue, Math.max(minValue, value));
      const y = yPadding + (1 - (clamped - minValue) / range) * drawableHeight;

      return `${x},${y}`;
    })
    .join(' ');
}

function parsePortNumber(value: string) {
  const parsed = Number.parseInt(value.trim(), 10);

  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return null;
  }

  return parsed;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function halfFloatToNumber(value: number) {
  const sign = (value & 0x8000) >> 15;
  const exponent = (value & 0x7c00) >> 10;
  const fraction = value & 0x03ff;

  if (exponent === 0) {
    if (fraction === 0) {
      return sign ? -0 : 0;
    }

    return (sign ? -1 : 1) * 2 ** -14 * (fraction / 1024);
  }

  if (exponent === 0x1f) {
    return fraction === 0 ? (sign ? -Infinity : Infinity) : Number.NaN;
  }

  return (sign ? -1 : 1) * 2 ** (exponent - 15) * (1 + fraction / 1024);
}

function quaternionToEulerDegrees(qw: number, qx: number, qy: number, qz: number) {
  const sinrCosp = 2 * (qw * qx + qy * qz);
  const cosrCosp = 1 - 2 * (qx * qx + qy * qy);
  const roll = Math.atan2(sinrCosp, cosrCosp);

  const sinp = 2 * (qw * qy - qz * qx);
  const pitch = Math.abs(sinp) >= 1 ? Math.sign(sinp) * (Math.PI / 2) : Math.asin(sinp);

  const sinyCosp = 2 * (qw * qz + qx * qy);
  const cosyCosp = 1 - 2 * (qy * qy + qz * qz);
  const yaw = Math.atan2(sinyCosp, cosyCosp);

  return {
    roll: (roll * 180) / Math.PI,
    pitch: (pitch * 180) / Math.PI,
    yaw: (yaw * 180) / Math.PI,
  };
}

function toBuffer(data: unknown) {
  if (Buffer.isBuffer(data)) {
    return data;
  }

  if (data instanceof Uint8Array) {
    return Buffer.from(data);
  }

  if (typeof data === 'string') {
    return Buffer.from(data, 'utf8');
  }

  return Buffer.from([]);
}

function parseFirmwarePacket(packet: Uint8Array) {
  if (packet.length !== PACKET_SIZE) {
    return null;
  }

  if (!PACKET_HEADER.every((byte, index) => packet[index] === byte)) {
    return null;
  }

  const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
  const counter = view.getUint32(3, true);
  const timestampUs = view.getUint32(7, true) + view.getUint32(11, true) * 2 ** 32;

  const accelRawX = view.getInt16(15, true);
  const accelRawY = view.getInt16(17, true);
  const accelRawZ = view.getInt16(19, true);
  const gyroRawX = view.getInt16(21, true);
  const gyroRawY = view.getInt16(23, true);
  const gyroRawZ = view.getInt16(25, true);

  const qx = halfFloatToNumber(view.getUint16(27, true));
  const qy = halfFloatToNumber(view.getUint16(29, true));
  const qz = halfFloatToNumber(view.getUint16(31, true));
  const qw = Math.sqrt(Math.max(0, 1 - (qx * qx + qy * qy + qz * qz)));
  const euler = quaternionToEulerDegrees(qw, qx, qy, qz);

  return {
    counter,
    timestampUs,
    sample: {
      ax: accelRawX * DEFAULT_ACCEL_M_S2_PER_LSB,
      ay: accelRawY * DEFAULT_ACCEL_M_S2_PER_LSB,
      az: accelRawZ * DEFAULT_ACCEL_M_S2_PER_LSB,
      gx: gyroRawX * DEFAULT_GYRO_DPS_PER_LSB,
      gy: gyroRawY * DEFAULT_GYRO_DPS_PER_LSB,
      gz: gyroRawZ * DEFAULT_GYRO_DPS_PER_LSB,
      roll: euler.roll,
      pitch: euler.pitch,
      yaw: euler.yaw,
    },
  };
}

function processPacketBufferData(buffer: Buffer, onPacket: (packet: Uint8Array) => void) {
  let cursor = 0;

  while (cursor <= buffer.length - PACKET_SIZE) {
    if (
      buffer[cursor] === PACKET_HEADER[0] &&
      buffer[cursor + 1] === PACKET_HEADER[1] &&
      buffer[cursor + 2] === PACKET_HEADER[2]
    ) {
      onPacket(buffer.subarray(cursor, cursor + PACKET_SIZE));
      cursor += PACKET_SIZE;
      continue;
    }

    cursor += 1;
  }

  if (cursor >= buffer.length) {
    return Buffer.alloc(0);
  }

  return Buffer.from(buffer.subarray(cursor));
}

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const [activePanel, setActivePanel] = useState<PanelKey>('monitor');
  const [protocol, setProtocol] = useState<Protocol>('TCP');
  const [ipAddress, setIpAddress] = useState('192.168.4.1');
  const [tcpPort, setTcpPort] = useState('3334');
  const [udpPort, setUdpPort] = useState('3333');
  const [isConnected, setIsConnected] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [packetsReceived, setPacketsReceived] = useState(0);
  const [packetsLost, setPacketsLost] = useState(0);
  const [sampleRateHz, setSampleRateHz] = useState(0);
  const [imuData, setImuData] = useState<ImuData>(initialImuData);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 0,
      timestamp: getTimestamp(),
      message: 'ESP32-S3 IMU Monitor initialized',
      type: 'info',
    },
  ]);

  const logIdRef = useRef(1);
  const historyIdRef = useRef(0);
  const dataTcpSocketRef = useRef<TcpSocket.Socket | null>(null);
  const controlTcpSocketRef = useRef<TcpSocket.Socket | null>(null);
  const udpSocketRef = useRef<ReturnType<typeof dgram.createSocket> | null>(null);
  const tcpDataBufferRef = useRef<Buffer>(Buffer.alloc(0));
  const controlTextBufferRef = useRef('');
  const sampleRatePointsRef = useRef<SampleRatePoint[]>([]);
  const lastCounterRef = useRef<number | null>(null);
  const lastDeviceTimestampUsRef = useRef<number | null>(null);
  const deviceTimestampOffsetMsRef = useRef<number | null>(null);
  const packetsReceivedRef = useRef(0);
  const packetsLostRef = useRef(0);
  const sampleRateHzRef = useRef(0);
  const latestImuDataRef = useRef<ImuData>(initialImuData);
  const pendingHistoryRef = useRef<HistoryPoint[]>([]);
  const telemetryDirtyRef = useRef(false);

  const addLog = useCallback((message: string, type: LogType = 'info') => {
    setLogs((previousLogs) => [
      ...previousLogs.slice(-79),
      {
        id: logIdRef.current++,
        timestamp: getTimestamp(),
        message,
        type,
      },
    ]);
  }, []);

  const cleanupSockets = useCallback(() => {
    if (dataTcpSocketRef.current) {
      dataTcpSocketRef.current.removeAllListeners();
      dataTcpSocketRef.current.destroy();
      dataTcpSocketRef.current = null;
    }

    if (controlTcpSocketRef.current) {
      controlTcpSocketRef.current.removeAllListeners();
      controlTcpSocketRef.current.destroy();
      controlTcpSocketRef.current = null;
    }

    if (udpSocketRef.current) {
      udpSocketRef.current.removeAllListeners();
      udpSocketRef.current.close();
      udpSocketRef.current = null;
    }

    tcpDataBufferRef.current = Buffer.alloc(0);
    controlTextBufferRef.current = '';
  }, []);

  const resetTelemetry = useCallback(() => {
    historyIdRef.current = 0;
    sampleRatePointsRef.current = [];
    lastCounterRef.current = null;
    lastDeviceTimestampUsRef.current = null;
    deviceTimestampOffsetMsRef.current = null;
    packetsReceivedRef.current = 0;
    packetsLostRef.current = 0;
    sampleRateHzRef.current = 0;
    latestImuDataRef.current = initialImuData;
    pendingHistoryRef.current = [];
    telemetryDirtyRef.current = false;
    setPacketsReceived(0);
    setPacketsLost(0);
    setSampleRateHz(0);
    setHistory([]);
    setImuData(initialImuData);
  }, []);

  const ingestPacket = useCallback((counter: number, timestampUs: number, sample: ImuData) => {
    const now = Date.now();
    let sampleTimestampMs = now;
    const hasValidDeviceTimestamp = Number.isFinite(timestampUs) && timestampUs > 0;

    if (hasValidDeviceTimestamp) {
      const deviceTimestampMs = timestampUs / 1000;
      const previousDeviceTimestampUs = lastDeviceTimestampUsRef.current;

      if (previousDeviceTimestampUs === null || timestampUs < previousDeviceTimestampUs) {
        deviceTimestampOffsetMsRef.current = now - deviceTimestampMs;
        sampleRatePointsRef.current = [];
      }

      lastDeviceTimestampUsRef.current = timestampUs;
      sampleTimestampMs = deviceTimestampMs + (deviceTimestampOffsetMsRef.current ?? 0);

      const nextPoints = [
        ...sampleRatePointsRef.current.filter((point) => timestampUs - point.timestampUs <= SAMPLE_RATE_WINDOW_US),
        { timestampUs },
      ];
      sampleRatePointsRef.current = nextPoints;

      if (nextPoints.length >= 2) {
        const firstPoint = nextPoints[0];
        const lastPoint = nextPoints[nextPoints.length - 1];
        const elapsedSeconds = (lastPoint.timestampUs - firstPoint.timestampUs) / 1_000_000;

        sampleRateHzRef.current = elapsedSeconds > 0 ? Math.round((nextPoints.length - 1) / elapsedSeconds) : 0;
      } else {
        sampleRateHzRef.current = 0;
      }
    } else {
      const nextPoints = [...sampleRatePointsRef.current.filter((point) => now - point.timestampUs <= 1000), { timestampUs: now }];
      sampleRatePointsRef.current = nextPoints;
      sampleRateHzRef.current = nextPoints.length;
    }

    packetsReceivedRef.current += 1;
    latestImuDataRef.current = sample;

    const previousCounter = lastCounterRef.current;
    if (previousCounter !== null && counter > previousCounter + 1) {
      packetsLostRef.current += counter - previousCounter - 1;
    }
    lastCounterRef.current = counter;

    pendingHistoryRef.current.push({
      id: historyIdRef.current++,
      timestamp: sampleTimestampMs,
      counter,
      ax: sample.ax,
      ay: sample.ay,
      az: sample.az,
      gx: sample.gx,
      gy: sample.gy,
      gz: sample.gz,
      roll: sample.roll,
      pitch: sample.pitch,
      yaw: sample.yaw,
    });

    if (pendingHistoryRef.current.length > MAX_PENDING_HISTORY_POINTS) {
      pendingHistoryRef.current = pendingHistoryRef.current.slice(-MAX_PENDING_HISTORY_POINTS);
    }

    telemetryDirtyRef.current = true;
  }, []);

  useEffect(() => {
    const uiUpdateInterval = activePanel === 'analysis' ? ANALYSIS_UI_UPDATE_INTERVAL_MS : UI_UPDATE_INTERVAL_MS;
    const interval = setInterval(() => {
      if (!telemetryDirtyRef.current) {
        return;
      }

      telemetryDirtyRef.current = false;
      const pendingHistory = pendingHistoryRef.current;
      pendingHistoryRef.current = [];

      setPacketsReceived(packetsReceivedRef.current);
      setPacketsLost(packetsLostRef.current);
      setSampleRateHz(sampleRateHzRef.current);
      setImuData(latestImuDataRef.current);

      if (pendingHistory.length > 0) {
        setHistory((previousHistory) => {
          if (pendingHistory.length >= MAX_HISTORY_POINTS) {
            return pendingHistory.slice(-MAX_HISTORY_POINTS);
          }

          const preservedCount = Math.max(0, MAX_HISTORY_POINTS - pendingHistory.length);
          return [...previousHistory.slice(-preservedCount), ...pendingHistory];
        });
      }
    }, uiUpdateInterval);

    return () => {
      clearInterval(interval);
    };
  }, [activePanel]);

  const processPacketBuffer = useCallback(
    (buffer: Buffer) => {
      return processPacketBufferData(buffer, (packetBuffer) => {
        const parsed = parseFirmwarePacket(packetBuffer);
        if (parsed) {
          ingestPacket(parsed.counter, parsed.timestampUs, parsed.sample);
        }
      });
    },
    [ingestPacket]
  );

  const selectedPort = protocol === 'TCP' ? tcpPort : udpPort;

  const startStreaming = useCallback(() => {
    if (isStreaming) {
      return;
    }

    const tcpDataPort = parsePortNumber(tcpPort);
    const udpDataPort = parsePortNumber(udpPort);

    if (!tcpDataPort || !udpDataPort) {
      addLog('Invalid TCP or UDP port configuration.', 'warn');
      return;
    }

    cleanupSockets();
    resetTelemetry();
    setIsRecording(false);
    setIsConnected(false);
    setIsStreaming(false);
    addLog(`Connecting to ${ipAddress} using ${protocol} mode`, 'info');

    const controlSocket = TcpSocket.createConnection(
      {
        host: ipAddress,
        port: CONTROL_TCP_PORT,
        connectTimeout: 4000,
      },
      () => {
        controlTcpSocketRef.current = controlSocket;
        const command =
          protocol === 'TCP'
            ? `SET MODE=TCP TCP_PORT=${tcpDataPort}\nSTATUS\n`
            : `SET MODE=UDP UDP_PORT=${udpDataPort}\nSTATUS\n`;

        controlSocket.write(command);
        addLog(`Control connected on ${ipAddress}:${CONTROL_TCP_PORT}`, 'success');

        if (protocol === 'TCP') {
          const dataSocket = TcpSocket.createConnection(
            {
              host: ipAddress,
              port: tcpDataPort,
              connectTimeout: 4000,
            },
            () => {
              dataTcpSocketRef.current = dataSocket;
              setIsConnected(true);
              setIsStreaming(true);
              addLog(`TCP data stream connected on ${ipAddress}:${tcpDataPort}`, 'success');
            }
          );

          dataSocket.on('data', (data) => {
              const combinedBuffer = Buffer.concat([tcpDataBufferRef.current, toBuffer(data)]) as Buffer;
              tcpDataBufferRef.current = processPacketBuffer(combinedBuffer) as Buffer;
          });
          dataSocket.on('error', (error) => {
            addLog(`TCP data error: ${getErrorMessage(error)}`, 'warn');
          });
          dataSocket.on('close', () => {
            addLog('TCP data stream closed', 'warn');
            setIsConnected(false);
            setIsStreaming(false);
            dataTcpSocketRef.current = null;
          });
          return;
        }

        const udpSocket = dgram.createSocket({ type: 'udp4', reusePort: true });
        udpSocketRef.current = udpSocket;

        udpSocket.on('message', (data) => {
          processPacketBuffer(toBuffer(data));
        });
        udpSocket.on('error', (error) => {
          addLog(`UDP error: ${getErrorMessage(error)}`, 'warn');
        });
        udpSocket.once('listening', () => {
          setIsConnected(true);
          setIsStreaming(true);
          addLog(`UDP listener bound on port ${udpDataPort}`, 'success');
        });

        udpSocket.bind(udpDataPort);
      }
    );

    controlSocket.setEncoding('utf8');
    controlSocket.on('data', (data) => {
      controlTextBufferRef.current += typeof data === 'string' ? data : toBuffer(data).toString('utf8');
      const lines = controlTextBufferRef.current.split(/\r?\n/);
      controlTextBufferRef.current = lines.pop() ?? '';
      lines.filter(Boolean).forEach((line) => addLog(`CTRL ${line}`, line.startsWith('ERR') ? 'warn' : 'info'));
    });
    controlSocket.on('error', (error) => {
      addLog(`Control error: ${getErrorMessage(error)}`, 'warn');
      setIsConnected(false);
      setIsStreaming(false);
    });
    controlSocket.on('close', () => {
      addLog('Control socket closed', 'info');
      controlTcpSocketRef.current = null;
    });
  }, [addLog, cleanupSockets, ipAddress, isStreaming, processPacketBuffer, protocol, resetTelemetry, tcpPort, udpPort]);

  const stopStreaming = useCallback(() => {
    cleanupSockets();
    if (isStreaming || isConnected) {
      addLog('Stream terminated', 'warn');
      addLog('Sockets closed', 'info');
    }
    setIsStreaming(false);
    setIsConnected(false);
    setIsRecording(false);
    setSampleRateHz(0);
  }, [addLog, cleanupSockets, isConnected, isStreaming]);

  const toggleRecording = useCallback(() => {
    setIsRecording((previousValue) => {
      if (previousValue) {
        addLog('Recording stopped. File saved.', 'warn');
      } else {
        addLog('CSV recording started: imu_data.csv', 'success');
      }

      return !previousValue;
    });
  }, [addLog]);

  useEffect(() => {
    return () => {
      cleanupSockets();
    };
  }, [cleanupSockets]);

  const lossPercentage = useMemo(() => {
    const totalPackets = packetsReceived + packetsLost;
    if (totalPackets === 0) {
      return 0;
    }

    return (packetsLost / totalPackets) * 100;
  }, [packetsLost, packetsReceived]);

  const filteredAnalysisHistory = useMemo(() => {
    return history.slice(-ANALYSIS_VISIBLE_SAMPLES);
  }, [history]);

  const analysisSeries = useMemo<AnalysisChartPoint[]>(
    () =>
      filteredAnalysisHistory.map((entry, index) => ({
        x: index,
        ax: entry.ax,
        ay: entry.ay,
        az: entry.az,
        gx: entry.gx,
        gy: entry.gy,
        gz: entry.gz,
        roll: entry.roll,
        pitch: entry.pitch,
        yaw: entry.yaw,
      })),
    [filteredAnalysisHistory]
  );
  const analysisChartWidth = Math.max(260, width - 84);

  const renderMonitorPanel = () => (
    <>
      <Card>
        <Text style={styles.cardTitle}>Control</Text>
        <View style={styles.buttonRow}>
          <ActionButton
            label={isStreaming ? 'Streaming' : 'Start Stream'}
            icon="play"
            accent="#FF6B00"
            disabled={isStreaming}
            onPress={startStreaming}
          />
          <ActionButton label="Stop" icon="stop" accent="#3A3A40" disabled={!isStreaming} onPress={stopStreaming} />
        </View>
        <ActionButton
          label={isRecording ? 'Stop Recording' : 'Record CSV'}
          icon={isRecording ? 'pause' : 'download'}
          accent={isRecording ? '#2979FF' : '#1D1D21'}
          disabled={!isStreaming && !isRecording}
          onPress={toggleRecording}
          fullWidth
        />
      </Card>

      <View style={styles.statsGrid}>
        <StatCard label="Received" value={String(packetsReceived)} accent="#FF6B00" />
        <StatCard label="Lost" value={String(packetsLost)} accent="#FF3D00" />
        <StatCard label="Loss %" value={`${lossPercentage.toFixed(2)}%`} accent="#2979FF" />
      </View>

      <Card>
        <Text style={styles.cardTitle}>IMU Readings</Text>
        <View style={styles.readingsGrid}>
          <ReadingTile label="Ax" value={formatValue(imuData.ax)} unit="m/s²" />
          <ReadingTile label="Ay" value={formatValue(imuData.ay)} unit="m/s²" />
          <ReadingTile label="Az" value={formatValue(imuData.az)} unit="m/s²" />
          <ReadingTile label="Gx" value={formatValue(imuData.gx)} unit="°/s" />
          <ReadingTile label="Gy" value={formatValue(imuData.gy)} unit="°/s" />
          <ReadingTile label="Gz" value={formatValue(imuData.gz)} unit="°/s" />
          <ReadingTile label="Roll" value={formatValue(imuData.roll)} unit="°" />
          <ReadingTile label="Pitch" value={formatValue(imuData.pitch)} unit="°" />
          <ReadingTile label="Yaw" value={formatValue(imuData.yaw)} unit="°" />
        </View>
      </Card>
    </>
  );

  const renderAnalysisPanel = () => (
    <>
      <Card>
        <Text style={styles.cardTitle}>Analysis Window</Text>
        <Text style={styles.cardSubtitle}>Plots are locked to the latest 10 seconds, capped at 1200 samples. When sample 1201 arrives, sample 1 is removed.</Text>
        <Text style={styles.cardSubtitle}>{`${analysisSeries.length} / ${ANALYSIS_VISIBLE_SAMPLES} visible samples`}</Text>
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Acceleration (m/s²)</Text>
        <LinePlot
          width={analysisChartWidth}
          height={ANALYSIS_CHART_HEIGHT}
          data={analysisSeries}
          keys={['ax', 'ay', 'az']}
          colors={['#3b82f6', '#60a5fa', '#93c5fd']}
          labels={['X', 'Y', 'Z']}
          yDomain={[ACCEL_PLOT_RANGE.min, ACCEL_PLOT_RANGE.max]}
          smoothingWindow={5}
          yAxisLabel="Y (m/s²)"
          xAxisLabel="Last 1200 samples (~10s)"
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Gyroscope (°/s)</Text>
        <LinePlot
          width={analysisChartWidth}
          height={ANALYSIS_CHART_HEIGHT}
          data={analysisSeries}
          keys={['gx', 'gy', 'gz']}
          colors={['#a855f7', '#c084fc', '#d8b4fe']}
          labels={['X', 'Y', 'Z']}
          yDomain={[GYRO_PLOT_RANGE.min, GYRO_PLOT_RANGE.max]}
          smoothingWindow={5}
          yAxisLabel="Y (°/s)"
          xAxisLabel="Last 1200 samples (~10s)"
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Euler Angles (°)</Text>
        <LinePlot
          width={analysisChartWidth}
          height={ANALYSIS_CHART_HEIGHT}
          data={analysisSeries}
          keys={['roll', 'pitch', 'yaw']}
          colors={['#f97316', '#fb923c', '#fdba74']}
          labels={['Roll', 'Pitch', 'Yaw']}
          yDomain={[ATTITUDE_PLOT_RANGE.min, ATTITUDE_PLOT_RANGE.max]}
          smoothingWindow={3}
          yAxisLabel="Y (°)"
          xAxisLabel="Last 1200 samples (~10s)"
        />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Latest Values</Text>
        {filteredAnalysisHistory.length === 0 ? (
          <Text style={styles.emptyText}>No samples yet.</Text>
        ) : (
          filteredAnalysisHistory
            .slice()
            .reverse()
            .slice(0, 6)
            .map((point) => (
              <View key={point.id} style={styles.historyRow}>
                <Text style={styles.historyLabel}>#{point.id}</Text>
                <Text style={styles.historyValue}>Ax {point.ax.toFixed(2)}</Text>
                <Text style={styles.historyValue}>Ay {point.ay.toFixed(2)}</Text>
                <Text style={styles.historyValue}>Az {point.az.toFixed(2)}</Text>
                <Text style={styles.historyValue}>Gz {point.gz.toFixed(1)}</Text>
                <Text style={styles.historyValue}>Yaw {point.yaw.toFixed(1)}</Text>
              </View>
            ))
        )}
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Log Output</Text>
        {logs
          .slice()
          .reverse()
          .slice(0, 10)
          .map((entry) => (
            <View key={entry.id} style={styles.logRow}>
              <View style={[styles.logDot, logDotStyles[entry.type]]} />
              <View style={styles.logTextWrap}>
                <Text style={styles.logTimestamp}>{entry.timestamp}</Text>
                <Text style={styles.logMessage}>{entry.message}</Text>
              </View>
            </View>
          ))}
      </Card>
    </>
  );

  const renderConfigPanel = () => (
    <Card>
      <Text style={styles.cardTitle}>Connection Settings</Text>
      <Text style={styles.cardSubtitle}>Update the target device and network ports.</Text>

      <Text style={styles.inputLabel}>IP Address</Text>
      <TextInput
        value={ipAddress}
        onChangeText={setIpAddress}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder="192.168.4.1"
        placeholderTextColor="#5B5B62"
      />

      <Text style={styles.inputLabel}>Protocol</Text>
      <View style={styles.protocolRow}>
        {(['TCP', 'UDP'] as const).map((value) => {
          const isSelected = protocol === value;

          return (
            <Pressable
              key={value}
              onPress={() => setProtocol(value)}
              style={[styles.protocolButton, isSelected ? styles.protocolButtonSelected : null]}>
              <Text style={[styles.protocolButtonText, isSelected ? styles.protocolButtonTextSelected : null]}>
                {value}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.inputLabel}>TCP Port</Text>
      <TextInput
        value={tcpPort}
        onChangeText={setTcpPort}
        style={styles.input}
        keyboardType="number-pad"
        placeholder="3334"
        placeholderTextColor="#5B5B62"
      />

      <Text style={styles.inputLabel}>UDP Port</Text>
      <TextInput
        value={udpPort}
        onChangeText={setUdpPort}
        style={styles.input}
        keyboardType="number-pad"
        placeholder="3333"
        placeholderTextColor="#5B5B62"
      />

      <View style={styles.configSummary}>
        <MaterialCommunityIcons name="access-point-network" size={18} color="#FF6B00" />
        <Text style={styles.configSummaryText}>Target endpoint: {ipAddress}:{selectedPort}</Text>
      </View>

      <View style={styles.configSummary}>
        <Ionicons name="hardware-chip-outline" size={18} color="#8A8D96" />
        <Text style={styles.configSummaryText}>Control TCP port is fixed to 3335 by the ESP32 firmware.</Text>
      </View>
    </Card>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <StatusBar style="light" />

      <View style={styles.statusBar}>
        <Text style={styles.statusLabel}>ESP32-S3</Text>
        <View style={styles.statusIndicators}>
          {isStreaming ? <StatusPill label="LIVE" color="#00E676" /> : null}
          {isRecording ? <StatusPill label="REC" color="#2979FF" /> : null}
          {!isStreaming && !isRecording ? <Text style={styles.standbyText}>STANDBY</Text> : null}
        </View>
      </View>

      <View style={styles.header}>
        <View style={styles.headerIconWrap}>
          <Ionicons name="radio" size={18} color="#050505" />
        </View>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>IMU DATA LOGGER</Text>
          <Text style={styles.headerSubtitle}>{protocol} · PORT {selectedPort} · {sampleRateHz || '--'} HZ</Text>
        </View>
        <View style={styles.connectionWrap}>
          <View style={[styles.connectionDot, isConnected ? styles.connectionDotActive : null]} />
          <Text style={styles.connectionText}>{isConnected ? 'ONLINE' : 'OFFLINE'}</Text>
        </View>
      </View>

      <View style={styles.accentLine} />

      <View style={styles.panelSelectorWrap}>
        <View style={styles.panelSelectorCard}>
          <Text style={styles.panelSelectorTitle}>Panels</Text>
          <View style={styles.topPanelContent}>
            {panelConfig.map((panel) => {
              const isActive = activePanel === panel.key;

              return (
                <Pressable
                  key={panel.key}
                  onPress={() => setActivePanel(panel.key)}
                  hitSlop={8}
                  style={[styles.topPanelButton, isActive ? styles.topPanelButtonActive : null]}>
                  <Ionicons name={panel.icon} size={18} color={isActive ? '#FF6B00' : '#9B9EA6'} />
                  <Text style={[styles.navText, isActive ? styles.navTextActive : null]}>{panel.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.contentArea}>
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.buildMarkerCard}>
            <Text style={styles.buildMarkerTitle}>NEW BUILD MARKER 2</Text>
            <Text style={styles.buildMarkerText}>FIXED 1200 SAMPLE WINDOW · BUILD 2</Text>
          </View>

          {activePanel === 'monitor' ? renderMonitorPanel() : null}
          {activePanel === 'analysis' ? renderAnalysisPanel() : null}
          {activePanel === 'config' ? renderConfigPanel() : null}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

function StatusPill({ label, color }: { label: string; color: string }) {
  return (
    <View style={styles.statusPill}>
      <View style={[styles.statusPillDot, { backgroundColor: color }]} />
      <Text style={[styles.statusPillText, { color }]}>{label}</Text>
    </View>
  );
}

function ActionButton({
  label,
  icon,
  accent,
  disabled,
  onPress,
  fullWidth = false,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  disabled?: boolean;
  onPress: () => void;
  fullWidth?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.actionButton,
        { backgroundColor: accent },
        fullWidth ? styles.actionButtonFullWidth : null,
        disabled ? styles.actionButtonDisabled : null,
      ]}>
      <Ionicons name={icon} size={16} color="#F7F7F7" />
      <Text style={styles.actionButtonText}>{label}</Text>
    </Pressable>
  );
}

function StatCard({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statAccent, { backgroundColor: accent }]} />
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

function ReadingTile({ label, value, unit }: { label: string; value: string; unit: string }) {
  return (
    <View style={styles.readingTile}>
      <Text style={styles.readingLabel}>{label}</Text>
      <Text style={styles.readingValue}>{value}</Text>
      <Text style={styles.readingUnit}>{unit}</Text>
    </View>
  );
}

function LinePlot({
  width,
  height,
  data,
  keys,
  colors,
  labels,
  yDomain,
  smoothingWindow = 1,
  yAxisLabel,
  xAxisLabel,
}: {
  width: number;
  height: number;
  data: AnalysisChartPoint[];
  keys: [keyof AnalysisChartPoint, keyof AnalysisChartPoint, keyof AnalysisChartPoint];
  colors: [string, string, string];
  labels: [string, string, string];
  yDomain: [number, number];
  smoothingWindow?: number;
  yAxisLabel: string;
  xAxisLabel: string;
}) {
  const valuesA = useMemo(
    () => movingAverage(data.map((entry) => entry[keys[0]] as number), smoothingWindow),
    [data, keys, smoothingWindow]
  );
  const valuesB = useMemo(
    () => movingAverage(data.map((entry) => entry[keys[1]] as number), smoothingWindow),
    [data, keys, smoothingWindow]
  );
  const valuesC = useMemo(
    () => movingAverage(data.map((entry) => entry[keys[2]] as number), smoothingWindow),
    [data, keys, smoothingWindow]
  );

  const pointsA = useMemo(
    () => toPolylinePoints(valuesA, width, height, yDomain),
    [height, valuesA, width, yDomain]
  );
  const pointsB = useMemo(
    () => toPolylinePoints(valuesB, width, height, yDomain),
    [height, valuesB, width, yDomain]
  );
  const pointsC = useMemo(
    () => toPolylinePoints(valuesC, width, height, yDomain),
    [height, valuesC, width, yDomain]
  );

  return (
    <>
      <View style={styles.axisTopRow}>
        <Text style={styles.axisLabel}>{yAxisLabel}</Text>
        <Text style={styles.axisValue}>max {safeNumber(yDomain[1], 0).toFixed(2)}</Text>
      </View>
      {data.length === 0 ? (
        <Text style={styles.emptyText}>Start streaming to populate analysis data.</Text>
      ) : (
        <Svg width={width} height={height}>
          <Polyline points={pointsA} stroke={colors[0]} strokeWidth={2} fill="none" />
          <Polyline points={pointsB} stroke={colors[1]} strokeWidth={2} fill="none" />
          <Polyline points={pointsC} stroke={colors[2]} strokeWidth={2} fill="none" />
        </Svg>
      )}
      <View style={styles.axisBottomRow}>
        <Text style={styles.axisValue}>min {safeNumber(yDomain[0], 0).toFixed(2)}</Text>
        <Text style={styles.axisLabel}>{xAxisLabel}</Text>
      </View>
      <View style={styles.legendRow}>
        <Text style={[styles.legendItem, { color: colors[0] }]}>{labels[0]}</Text>
        <Text style={[styles.legendItem, { color: colors[1] }]}>{labels[1]}</Text>
        <Text style={[styles.legendItem, { color: colors[2] }]}>{labels[2]}</Text>
      </View>
    </>
  );
}

const logDotStyles = StyleSheet.create({
  info: {
    backgroundColor: '#6B7280',
  },
  success: {
    backgroundColor: '#00E676',
  },
  warn: {
    backgroundColor: '#FFB020',
  },
});

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0E0E10',
  },
  statusBar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#1A1A1E',
    backgroundColor: '#080809',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusLabel: {
    color: '#555',
    fontSize: 10,
    letterSpacing: 2.5,
    fontWeight: '700',
  },
  statusIndicators: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusPillDot: {
    width: 6,
    height: 6,
    borderRadius: 999,
  },
  statusPillText: {
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: '700',
  },
  standbyText: {
    color: '#333',
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: '700',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#141416',
    borderBottomWidth: 1,
    borderBottomColor: '#2A2A2E',
  },
  headerIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: '#FF6B00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
  },
  headerTitle: {
    color: '#E6E6E6',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  headerSubtitle: {
    marginTop: 4,
    color: '#666A72',
    fontSize: 11,
    letterSpacing: 1.8,
  },
  connectionWrap: {
    alignItems: 'center',
    gap: 4,
  },
  connectionDot: {
    width: 10,
    height: 10,
    borderRadius: 999,
    backgroundColor: '#333',
  },
  connectionDotActive: {
    backgroundColor: '#00E676',
  },
  connectionText: {
    color: '#52545B',
    fontSize: 9,
    letterSpacing: 1.6,
    fontWeight: '700',
  },
  accentLine: {
    height: 2,
    backgroundColor: '#FF6B00',
  },
  contentArea: {
    flex: 1,
  },
  panelSelectorWrap: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 8,
    backgroundColor: '#0E0E10',
  },
  panelSelectorCard: {
    backgroundColor: '#141416',
    borderWidth: 1,
    borderColor: '#26262C',
    borderRadius: 18,
    padding: 14,
    gap: 12,
  },
  buildMarkerCard: {
    backgroundColor: '#3A0D0D',
    borderWidth: 1,
    borderColor: '#FF453A',
    borderRadius: 18,
    padding: 14,
    gap: 6,
  },
  buildMarkerTitle: {
    color: '#FFB4AE',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  buildMarkerText: {
    color: '#FFE5E2',
    fontSize: 13,
    fontWeight: '700',
  },
  panelSelectorTitle: {
    color: '#F5F5F6',
    fontSize: 15,
    fontWeight: '700',
  },
  topPanelContent: {
    flexDirection: 'row',
    gap: 10,
  },
  topPanelButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2A2A2E',
    backgroundColor: '#141416',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  topPanelButtonActive: {
    borderColor: '#FF6B00',
    backgroundColor: '#2A1708',
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 40,
    gap: 12,
  },
  card: {
    backgroundColor: '#141416',
    borderWidth: 1,
    borderColor: '#26262C',
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  cardTitle: {
    color: '#F5F5F6',
    fontSize: 16,
    fontWeight: '700',
  },
  cardSubtitle: {
    color: '#8A8D96',
    fontSize: 13,
    lineHeight: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  timeRangeRow: {
    flexDirection: 'row',
    gap: 10,
  },
  timeRangeButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#303038',
    backgroundColor: '#101013',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeRangeButtonSelected: {
    borderColor: '#FF6B00',
    backgroundColor: '#2A1708',
  },
  timeRangeButtonText: {
    color: '#9B9EA6',
    fontSize: 14,
    fontWeight: '700',
  },
  timeRangeButtonTextSelected: {
    color: '#FF6B00',
  },
  actionButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  actionButtonFullWidth: {
    flex: 0,
    width: '100%',
  },
  actionButtonDisabled: {
    opacity: 0.45,
  },
  actionButtonText: {
    color: '#F7F7F7',
    fontSize: 14,
    fontWeight: '700',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#141416',
    borderWidth: 1,
    borderColor: '#26262C',
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  statAccent: {
    width: 28,
    height: 3,
    borderRadius: 999,
  },
  statLabel: {
    color: '#8A8D96',
    fontSize: 12,
  },
  statValue: {
    color: '#F7F7F7',
    fontSize: 20,
    fontWeight: '700',
  },
  readingsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  readingTile: {
    width: '31%',
    minWidth: 96,
    backgroundColor: '#1A1A1E',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#26262C',
    padding: 12,
    gap: 4,
  },
  readingLabel: {
    color: '#8A8D96',
    fontSize: 12,
    fontWeight: '700',
  },
  readingValue: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
  },
  readingUnit: {
    color: '#6A6E75',
    fontSize: 11,
  },
  emptyText: {
    color: '#7C8089',
    fontSize: 13,
  },
  axisTopRow: {
    marginBottom: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  axisBottomRow: {
    marginTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  axisLabel: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '600',
  },
  axisValue: {
    color: '#64748b',
    fontSize: 11,
  },
  legendRow: {
    marginTop: 4,
    flexDirection: 'row',
    gap: 10,
  },
  legendItem: {
    fontSize: 11,
    fontWeight: '700',
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#232328',
  },
  historyLabel: {
    color: '#A0A3AB',
    width: 40,
    fontSize: 12,
    fontWeight: '700',
  },
  historyValue: {
    color: '#E8E8EA',
    fontSize: 12,
    flex: 1,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#232328',
  },
  logDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
    marginTop: 4,
  },
  logTextWrap: {
    flex: 1,
    gap: 3,
  },
  logTimestamp: {
    color: '#8A8D96',
    fontSize: 11,
    fontWeight: '700',
  },
  logMessage: {
    color: '#E8E8EA',
    fontSize: 13,
    lineHeight: 18,
  },
  inputLabel: {
    color: '#C7C9D0',
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#303038',
    backgroundColor: '#101013',
    color: '#F6F6F7',
    paddingHorizontal: 14,
    fontSize: 15,
  },
  protocolRow: {
    flexDirection: 'row',
    gap: 10,
  },
  protocolButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#303038',
    backgroundColor: '#101013',
    alignItems: 'center',
    justifyContent: 'center',
  },
  protocolButtonSelected: {
    borderColor: '#FF6B00',
    backgroundColor: '#2A1708',
  },
  protocolButtonText: {
    color: '#9B9EA6',
    fontSize: 14,
    fontWeight: '700',
  },
  protocolButtonTextSelected: {
    color: '#FF6B00',
  },
  configSummary: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#101013',
    borderWidth: 1,
    borderColor: '#26262C',
  },
  configSummaryText: {
    color: '#E8E8EA',
    fontSize: 13,
    flex: 1,
  },
  navText: {
    color: '#9B9EA6',
    fontSize: 11,
    fontWeight: '700',
  },
  navTextActive: {
    color: '#FF6B00',
  },
});
