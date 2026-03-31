import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

type Protocol = 'TCP' | 'UDP';
type TabKey = 'monitor' | 'analysis' | 'settings';
type LogType = 'info' | 'error' | 'success' | 'warn';

type LogEntry = {
  id: number;
  timestamp: string;
  message: string;
  type: LogType;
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

type ChartPoint = {
  idx: number;
  time: number;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
};

const ACTIVE_LINES: Array<keyof Pick<ChartPoint, 'ax' | 'ay' | 'az' | 'gx' | 'gy' | 'gz'>> = [
  'ax',
  'ay',
  'az',
  'gx',
  'gy',
  'gz',
];

const LINE_CONFIG = [
  { key: 'ax', color: '#ff6b00', label: 'aX' },
  { key: 'ay', color: '#ff9100', label: 'aY' },
  { key: 'az', color: '#ffab40', label: 'aZ' },
  { key: 'gx', color: '#00e5ff', label: 'gX' },
  { key: 'gy', color: '#18ffff', label: 'gY' },
  { key: 'gz', color: '#84ffff', label: 'gZ' },
] as const;

function getTimestamp() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
}

function sensorValueLine(label: string, value: number, color: string) {
  return (
    <View key={label} style={styles.sensorRow}>
      <Text style={[styles.sensorLabel, { color }]}>{label}</Text>
      <Text style={styles.sensorValue}>{`${value >= 0 ? '+' : ''}${value.toFixed(2)}`}</Text>
    </View>
  );
}

function calcMiniBarHeight(value: number, min = 6, max = 34) {
  const normalized = Math.min(1, Math.max(0, Math.abs(value) / 12));
  return min + normalized * (max - min);
}

export default function App() {
  const [ipAddress, setIpAddress] = useState('192.168.4.1');
  const [tcpPort, setTcpPort] = useState('8080');
  const [udpPort, setUdpPort] = useState('8081');
  const [protocol, setProtocol] = useState<Protocol>('TCP');
  const [activeTab, setActiveTab] = useState<TabKey>('monitor');
  const [isConnected, setIsConnected] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [packetsReceived, setPacketsReceived] = useState(0);
  const [packetsLost, setPacketsLost] = useState(0);
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [imuData, setImuData] = useState<ImuData>({
    ax: 0,
    ay: 0,
    az: 9.81,
    gx: 0,
    gy: 0,
    gz: 0,
    roll: 0,
    pitch: 0,
    yaw: 0,
  });
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: 0,
      timestamp: getTimestamp(),
      message: 'ESP32-S3 IMU Monitor v2.1 initialized',
      type: 'info',
    },
  ]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chartIndexRef = useRef(0);
  const logIdRef = useRef(1);
  const startTimeRef = useRef(0);

  const addLog = useCallback((message: string, type: LogType = 'info') => {
    setLogs((prev) => [
      ...prev.slice(-99),
      { id: logIdRef.current++, timestamp: getTimestamp(), message, type },
    ]);
  }, []);

  const stopStreaming = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsStreaming(false);
    setIsConnected(false);
    addLog('Stream terminated', 'warn');
    addLog('Socket closed', 'info');
  }, [addLog]);

  const startStreaming = useCallback(() => {
    if (isStreaming) {
      return;
    }

    setIsConnected(true);
    setIsStreaming(true);
    startTimeRef.current = Date.now();
    addLog(`Connecting -> ${ipAddress}:${protocol === 'TCP' ? tcpPort : udpPort} [${protocol}]`, 'info');

    setTimeout(() => {
      addLog(`${protocol} socket established`, 'success');
      addLog('IMU stream active @ 50 Hz', 'success');
    }, 300);

    timerRef.current = setInterval(() => {
      const t = Date.now() - startTimeRef.current;
      const freq = 0.002;
      const noise = () => (Math.random() - 0.5) * 0.3;

      const nextData: ImuData = {
        ax: Math.sin(t * freq) * 2 + noise(),
        ay: Math.cos(t * freq * 1.3) * 1.5 + noise(),
        az: 9.81 + Math.sin(t * freq * 0.7) * 0.5 + noise(),
        gx: Math.sin(t * freq * 0.8) * 50 + noise() * 10,
        gy: Math.cos(t * freq * 1.1) * 30 + noise() * 10,
        gz: Math.sin(t * freq * 0.5) * 20 + noise() * 10,
        roll: Math.sin(t * freq * 0.6) * 15 + noise() * 2,
        pitch: Math.cos(t * freq * 0.9) * 10 + noise() * 2,
        yaw: (t * 0.01) % 360,
      };

      setImuData(nextData);
      setPacketsReceived((prev) => prev + 1);
      if (Math.random() < 0.005) {
        setPacketsLost((prev) => prev + 1);
      }

      setChartData((prev) => {
        const idx = chartIndexRef.current++;
        const point: ChartPoint = {
          idx,
          time: t,
          ax: +nextData.ax.toFixed(2),
          ay: +nextData.ay.toFixed(2),
          az: +nextData.az.toFixed(2),
          gx: +(nextData.gx / 10).toFixed(2),
          gy: +(nextData.gy / 10).toFixed(2),
          gz: +(nextData.gz / 10).toFixed(2),
        };
        const updated = [...prev, point];
        return updated.length > 100 ? updated.slice(-100) : updated;
      });
    }, 80);
  }, [addLog, ipAddress, isStreaming, protocol, tcpPort, udpPort]);

  const toggleRecording = useCallback(() => {
    setIsRecording((prev) => {
      if (!prev) {
        addLog('CSV recording -> imu_data.csv', 'success');
      } else {
        addLog('Recording stopped. File saved.', 'warn');
      }
      return !prev;
    });
  }, [addLog]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  const lossPercentage = useMemo(() => {
    if (packetsReceived === 0 && packetsLost === 0) {
      return 0;
    }
    return (packetsLost / (packetsReceived + packetsLost)) * 100;
  }, [packetsLost, packetsReceived]);

  const lossColor =
    lossPercentage > 5 ? '#ff3d3d' : lossPercentage > 1 ? '#ffab00' : '#00e676';

  const chartTail = chartData.slice(-18);

  return (
    <View style={styles.screen}>
      <View style={styles.statusBarStrip}>
        <Text style={styles.statusLeftText}>ESP32-S3</Text>
        <View style={styles.statusRightGroup}>
          {isStreaming && (
            <View style={styles.statusChip}>
              <View style={[styles.dot, { backgroundColor: '#00e676' }]} />
              <Text style={[styles.liveText, { color: '#00e676' }]}>LIVE</Text>
            </View>
          )}
          {isRecording && (
            <View style={styles.statusChip}>
              <View style={[styles.dot, { backgroundColor: '#2979ff' }]} />
              <Text style={[styles.liveText, { color: '#2979ff' }]}>REC</Text>
            </View>
          )}
          {!isStreaming && !isRecording && <Text style={styles.standbyText}>STANDBY</Text>}
        </View>
      </View>

      <View style={styles.header}>
        <View style={styles.headerBadge}>
          <Text style={styles.headerBadgeText}>⦿</Text>
        </View>
        <View style={styles.headerMiddle}>
          <Text style={styles.headerTitle}>IMU DATA LOGGER</Text>
          <Text style={styles.headerSubTitle}>{`${protocol} · PORT ${protocol === 'TCP' ? tcpPort : udpPort} · 50 HZ`}</Text>
        </View>
        <View style={styles.headerRight}>
          <View style={[styles.onlineDot, { backgroundColor: isConnected ? '#00e676' : '#333333' }]} />
          <Text style={styles.onlineText}>{isConnected ? 'Online' : 'Offline'}</Text>
        </View>
      </View>

      <View style={styles.accentLine} />

      <View style={styles.topNavWrap}>
        <View style={styles.topNavRow}>
          <Pressable style={[styles.topTabButton, activeTab === 'monitor' ? styles.topTabButtonActive : null]} onPress={() => setActiveTab('monitor')}>
            <Text style={[styles.topTabIcon, activeTab === 'monitor' ? styles.tabOn : styles.tabOff]}>◉</Text>
            <Text style={[styles.topTabLabel, activeTab === 'monitor' ? styles.tabOn : styles.tabOff]}>MONITOR</Text>
          </Pressable>

          <Pressable style={[styles.topTabButton, activeTab === 'analysis' ? styles.topTabButtonActive : null]} onPress={() => setActiveTab('analysis')}>
            <Text style={[styles.topTabIcon, activeTab === 'analysis' ? styles.tabOn : styles.tabOff]}>◔</Text>
            <Text style={[styles.topTabLabel, activeTab === 'analysis' ? styles.tabOn : styles.tabOff]}>ANALYSIS</Text>
          </Pressable>

          <Pressable style={[styles.topTabButton, activeTab === 'settings' ? styles.topTabButtonActive : null]} onPress={() => setActiveTab('settings')}>
            <Text style={[styles.topTabIcon, activeTab === 'settings' ? styles.tabOn : styles.tabOff]}>⚙</Text>
            <Text style={[styles.topTabLabel, activeTab === 'settings' ? styles.tabOn : styles.tabOff]}>CONFIG</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {activeTab === 'monitor' && (
          <>
            <View style={styles.controlsRow}>
              <Pressable
                onPress={startStreaming}
                style={[styles.controlButton, isStreaming ? styles.startActive : styles.startIdle]}
              >
                <Text style={[styles.controlText, { color: isStreaming ? '#0a0a0a' : '#00e676' }]}>▶ START</Text>
              </Pressable>

              <Pressable
                onPress={stopStreaming}
                style={[styles.controlButton, !isStreaming ? styles.stopDisabled : styles.stopActive]}
              >
                <Text style={[styles.controlText, { color: !isStreaming ? '#444444' : '#ff3d3d' }]}>■ STOP</Text>
              </Pressable>

              <Pressable
                onPress={toggleRecording}
                style={[styles.controlButton, isRecording ? styles.recordActive : styles.recordIdle]}
              >
                <Text style={[styles.controlText, { color: isRecording ? '#ffffff' : '#2979ff' }]}>
                  ⬤ {isRecording ? 'REC' : 'RECORD'}
                </Text>
              </Pressable>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardAccent} />
                <Text style={styles.cardHeaderText}>TELEMETRY</Text>
              </View>
              <View style={styles.telemetryGrid}>
                <View style={styles.telemetryCell}>
                  <Text style={styles.telemetryValue}>{packetsReceived.toLocaleString()}</Text>
                  <Text style={styles.telemetryLabel}>RECEIVED</Text>
                </View>
                <View style={styles.telemetryCell}>
                  <Text style={[styles.telemetryValue, { color: '#ff3d3d' }]}>{packetsLost.toLocaleString()}</Text>
                  <Text style={styles.telemetryLabel}>LOST</Text>
                </View>
                <View style={styles.telemetryCell}>
                  <Text style={[styles.telemetryValue, { color: lossColor }]}>{`${lossPercentage.toFixed(1)}%`}</Text>
                  <Text style={styles.telemetryLabel}>LOSS</Text>
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={styles.cardAccent} />
                <Text style={styles.cardHeaderText}>IMU DATA</Text>
              </View>
              <View style={styles.cardBody}>
                <View style={[styles.sensorBlock, { borderLeftColor: '#ff6b00' }]}>
                  <View style={styles.sensorHeaderRow}>
                    <Text style={[styles.sensorBlockTitle, { color: '#ff6b00' }]}>ACCELEROMETER</Text>
                    <Text style={styles.sensorUnit}>m/s²</Text>
                  </View>
                  {sensorValueLine('aX', imuData.ax, '#ff6b00')}
                  {sensorValueLine('aY', imuData.ay, '#ff6b00')}
                  {sensorValueLine('aZ', imuData.az, '#ff6b00')}
                </View>

                <View style={[styles.sensorBlock, { borderLeftColor: '#00e5ff' }]}>
                  <View style={styles.sensorHeaderRow}>
                    <Text style={[styles.sensorBlockTitle, { color: '#00e5ff' }]}>GYROSCOPE</Text>
                    <Text style={styles.sensorUnit}>°/s</Text>
                  </View>
                  {sensorValueLine('gX', imuData.gx, '#00e5ff')}
                  {sensorValueLine('gY', imuData.gy, '#00e5ff')}
                  {sensorValueLine('gZ', imuData.gz, '#00e5ff')}
                </View>

                <View style={[styles.sensorBlock, { borderLeftColor: '#aa00ff' }]}>
                  <View style={styles.sensorHeaderRow}>
                    <Text style={[styles.sensorBlockTitle, { color: '#aa00ff' }]}>ORIENTATION</Text>
                    <Text style={styles.sensorUnit}>deg</Text>
                  </View>
                  {sensorValueLine('Roll', imuData.roll, '#aa00ff')}
                  {sensorValueLine('Pitch', imuData.pitch, '#aa00ff')}
                  {sensorValueLine('Yaw', imuData.yaw, '#aa00ff')}
                </View>
              </View>
            </View>
          </>
        )}

        {activeTab === 'analysis' && (
          <>
            <View style={styles.card}>
              <View style={styles.cardHeaderBetween}>
                <View style={styles.headerLeftGroup}>
                  <View style={styles.cardAccent} />
                  <Text style={styles.cardHeaderText}>LIVE PLOT</Text>
                </View>
                <Text style={styles.smallCounter}>{`${chartData.length} PTS`}</Text>
              </View>
              <View style={styles.cardBody}>
                <View style={styles.plotArea}>
                  <View style={styles.plotBarsRow}>
                    {chartTail.map((point) => (
                      <View key={point.idx} style={styles.plotColumn}>
                        <View style={[styles.plotBar, { backgroundColor: '#ff6b00', height: calcMiniBarHeight(point.ax) }]} />
                        <View style={[styles.plotBar, { backgroundColor: '#00e5ff', height: calcMiniBarHeight(point.gx) }]} />
                        <View style={[styles.plotBar, { backgroundColor: '#aa00ff', height: calcMiniBarHeight(point.gz) }]} />
                      </View>
                    ))}
                  </View>
                </View>
                <View style={styles.legendWrap}>
                  {LINE_CONFIG.map((line) => {
                    const active = ACTIVE_LINES.includes(line.key);
                    return (
                      <View key={line.key} style={[styles.legendChip, active ? styles.legendChipOn : styles.legendChipOff]}>
                        <View style={[styles.legendStroke, { backgroundColor: line.color }]} />
                        <Text style={[styles.legendText, active ? styles.legendTextOn : styles.legendTextOff]}>{line.label}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeaderBetween}>
                <View style={styles.headerLeftGroup}>
                  <View style={styles.cardAccent} />
                  <Text style={styles.cardHeaderText}>CONSOLE</Text>
                </View>
                <Text style={styles.smallCounter}>{`${logs.length} LOG`}</Text>
              </View>
              <ScrollView style={styles.logArea} contentContainerStyle={styles.logBody}>
                {logs.length === 0 ? (
                  <Text style={styles.logEmpty}>&gt; awaiting connection_</Text>
                ) : (
                  logs.map((log) => {
                    const typePrefix =
                      log.type === 'error'
                        ? 'ERR'
                        : log.type === 'success'
                          ? 'OK '
                          : log.type === 'warn'
                            ? 'WRN'
                            : 'INF';

                    const typeColor =
                      log.type === 'error'
                        ? '#ff3d3d'
                        : log.type === 'success'
                          ? '#00e676'
                          : log.type === 'warn'
                            ? '#ffab00'
                            : '#777777';

                    return (
                      <View key={log.id} style={styles.logRow}>
                        <Text style={styles.logTime}>{log.timestamp}</Text>
                        <Text style={[styles.logType, { color: typeColor }]}>{`[${typePrefix}]`}</Text>
                        <Text style={styles.logMessage}>{log.message}</Text>
                      </View>
                    );
                  })
                )}
                <Text style={styles.cursor}>_</Text>
              </ScrollView>
            </View>
          </>
        )}

        {activeTab === 'settings' && (
          <View style={styles.card}>
            <View style={styles.cardHeaderBetween}>
              <View style={styles.headerLeftGroup}>
                <View style={styles.cardAccent} />
                <Text style={styles.cardHeaderText}>CONNECTION</Text>
              </View>
              <Text style={[styles.statusBadge, isConnected ? styles.statusLive : styles.statusOffline]}>
                {isConnected ? '● LIVE' : '○ OFFLINE'}
              </Text>
            </View>

            <View style={styles.cardBody}>
              <Text style={styles.inputLabel}>ESP32 IP ADDRESS</Text>
              <TextInput
                value={ipAddress}
                onChangeText={setIpAddress}
                placeholder="192.168.4.1"
                placeholderTextColor="#444444"
                style={styles.input}
              />

              <View style={styles.doubleInputRow}>
                <View style={styles.doubleInputCol}>
                  <Text style={styles.inputLabel}>TCP PORT</Text>
                  <TextInput
                    value={tcpPort}
                    onChangeText={setTcpPort}
                    placeholder="8080"
                    placeholderTextColor="#444444"
                    style={styles.input}
                    keyboardType="numeric"
                  />
                </View>
                <View style={styles.doubleInputCol}>
                  <Text style={styles.inputLabel}>UDP PORT</Text>
                  <TextInput
                    value={udpPort}
                    onChangeText={setUdpPort}
                    placeholder="8081"
                    placeholderTextColor="#444444"
                    style={styles.input}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              <Text style={styles.inputLabel}>PROTOCOL</Text>
              <View style={styles.protocolWrap}>
                <Pressable
                  onPress={() => setProtocol('TCP')}
                  style={[styles.protocolButton, protocol === 'TCP' ? styles.protocolOn : styles.protocolOff]}
                >
                  <Text style={[styles.protocolText, protocol === 'TCP' ? styles.protocolTextOn : styles.protocolTextOff]}>TCP</Text>
                </Pressable>
                <Pressable
                  onPress={() => setProtocol('UDP')}
                  style={[styles.protocolButton, protocol === 'UDP' ? styles.protocolOn : styles.protocolOff]}
                >
                  <Text style={[styles.protocolText, protocol === 'UDP' ? styles.protocolTextOn : styles.protocolTextOff]}>UDP</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#0e0e10',
  },
  statusBarStrip: {
    backgroundColor: '#080809',
    borderBottomWidth: 1,
    borderBottomColor: '#1a1a1e',
    paddingHorizontal: 16,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusLeftText: {
    color: '#555555',
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: '600',
  },
  statusRightGroup: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 99,
  },
  liveText: {
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: '700',
  },
  standbyText: {
    color: '#333333',
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: '600',
  },
  header: {
    backgroundColor: '#141416',
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a2e',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerBadge: {
    width: 36,
    height: 36,
    borderRadius: 4,
    backgroundColor: '#ff6b00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBadgeText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '700',
  },
  headerMiddle: {
    flex: 1,
  },
  headerTitle: {
    color: '#e0e0e0',
    fontSize: 14,
    letterSpacing: 0.8,
    fontWeight: '600',
  },
  headerSubTitle: {
    color: '#555555',
    fontSize: 9,
    marginTop: 2,
    letterSpacing: 1.5,
    fontWeight: '500',
  },
  headerRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 99,
  },
  onlineText: {
    color: '#444444',
    fontSize: 7,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    fontWeight: '600',
  },
  accentLine: {
    height: 2,
    backgroundColor: '#ff6b00',
  },
  topNavWrap: {
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 4,
  },
  topNavRow: {
    width: '100%',
    maxWidth: 390,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topTabButton: {
    flex: 1,
    minHeight: 56,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#2a2a2e',
    backgroundColor: '#141416',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
  },
  topTabButtonActive: {
    borderColor: '#ff6b00',
    backgroundColor: '#24150b',
  },
  scrollContainer: {
    width: '100%',
    maxWidth: 390,
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 8,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  controlButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 4,
    paddingVertical: 12,
  },
  controlText: {
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: '700',
  },
  startActive: {
    backgroundColor: '#00e676',
    borderColor: '#00e676',
  },
  startIdle: {
    backgroundColor: '#1a1a1e',
    borderColor: '#00e67666',
  },
  stopActive: {
    backgroundColor: '#1a1a1e',
    borderColor: '#ff3d3d66',
  },
  stopDisabled: {
    backgroundColor: '#1a1a1e',
    borderColor: '#2a2a2e',
  },
  recordActive: {
    backgroundColor: '#2979ff',
    borderColor: '#2979ff',
  },
  recordIdle: {
    backgroundColor: '#1a1a1e',
    borderColor: '#2979ff66',
  },
  card: {
    backgroundColor: '#1a1a1e',
    borderColor: '#2a2a2e',
    borderWidth: 1,
    borderRadius: 4,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a2e',
    backgroundColor: '#141416',
    gap: 8,
  },
  cardHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a2e',
    backgroundColor: '#141416',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardAccent: {
    width: 3,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#ff6b00',
  },
  cardHeaderText: {
    color: '#888888',
    fontSize: 11,
    letterSpacing: 1.6,
    fontWeight: '700',
  },
  smallCounter: {
    color: '#444444',
    fontSize: 9,
    letterSpacing: 1,
    fontWeight: '600',
  },
  telemetryGrid: {
    flexDirection: 'row',
    gap: 1,
    backgroundColor: '#2a2a2e',
  },
  telemetryCell: {
    flex: 1,
    backgroundColor: '#1a1a1e',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
  },
  telemetryValue: {
    color: '#e0e0e0',
    fontSize: 20,
    fontWeight: '600',
  },
  telemetryLabel: {
    color: '#555555',
    fontSize: 8,
    letterSpacing: 1.7,
    marginTop: 4,
    fontWeight: '600',
  },
  cardBody: {
    padding: 12,
    gap: 8,
  },
  sensorBlock: {
    borderWidth: 1,
    borderColor: '#2a2a2e',
    borderLeftWidth: 2,
    borderRadius: 4,
    backgroundColor: '#141416',
    padding: 10,
    gap: 2,
  },
  sensorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  sensorBlockTitle: {
    fontSize: 9,
    letterSpacing: 1.8,
    fontWeight: '700',
  },
  sensorUnit: {
    color: '#444444',
    fontSize: 8,
    letterSpacing: 1,
    fontWeight: '500',
  },
  sensorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#1e1e22',
  },
  sensorLabel: {
    fontSize: 10,
    letterSpacing: 1.4,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  sensorValue: {
    color: '#e0e0e0',
    fontSize: 16,
    fontWeight: '600',
  },
  plotArea: {
    height: 200,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#222222',
    backgroundColor: '#0e0e10',
    paddingHorizontal: 8,
    paddingVertical: 8,
    justifyContent: 'flex-end',
  },
  plotBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 4,
  },
  plotColumn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
  },
  plotBar: {
    width: '100%',
    minHeight: 4,
    borderRadius: 2,
  },
  legendWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  legendChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendChipOn: {
    borderColor: '#333333',
    backgroundColor: '#141416',
  },
  legendChipOff: {
    borderColor: '#222222',
    backgroundColor: 'transparent',
  },
  legendStroke: {
    width: 8,
    height: 2,
  },
  legendText: {
    fontSize: 8,
    letterSpacing: 1,
    fontWeight: '600',
  },
  legendTextOn: {
    color: '#999999',
  },
  legendTextOff: {
    color: '#444444',
  },
  logArea: {
    height: 150,
    backgroundColor: '#0a0a0c',
    borderTopWidth: 1,
    borderTopColor: '#111111',
  },
  logBody: {
    padding: 10,
    gap: 4,
  },
  logEmpty: {
    color: '#333333',
    fontSize: 10,
  },
  logRow: {
    flexDirection: 'row',
    gap: 6,
  },
  logTime: {
    color: '#333333',
    fontSize: 9,
    minWidth: 56,
  },
  logType: {
    fontSize: 9,
    minWidth: 28,
    fontWeight: '600',
  },
  logMessage: {
    flex: 1,
    color: '#777777',
    fontSize: 9,
  },
  cursor: {
    color: '#ff6b00',
    fontSize: 10,
    fontWeight: '700',
  },
  statusBadge: {
    fontSize: 9,
    letterSpacing: 1,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderRadius: 3,
    overflow: 'hidden',
  },
  statusLive: {
    color: '#00e676',
    borderColor: '#00e67633',
    backgroundColor: '#00e67614',
  },
  statusOffline: {
    color: '#666666',
    borderColor: '#333333',
    backgroundColor: '#333333',
  },
  inputLabel: {
    color: '#666666',
    fontSize: 9,
    letterSpacing: 1.6,
    fontWeight: '700',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#0e0e10',
    borderWidth: 1,
    borderColor: '#2a2a2e',
    borderRadius: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#e0e0e0',
    fontSize: 13,
    marginBottom: 10,
  },
  doubleInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  doubleInputCol: {
    flex: 1,
  },
  protocolWrap: {
    backgroundColor: '#0e0e10',
    borderWidth: 1,
    borderColor: '#2a2a2e',
    borderRadius: 4,
    flexDirection: 'row',
    padding: 2,
  },
  protocolButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  protocolOn: {
    backgroundColor: '#ff6b00',
  },
  protocolOff: {
    backgroundColor: 'transparent',
  },
  protocolText: {
    fontSize: 11,
    letterSpacing: 1.6,
    fontWeight: '700',
  },
  protocolTextOn: {
    color: '#000000',
  },
  protocolTextOff: {
    color: '#666666',
  },
  topTabIcon: {
    fontSize: 14,
    fontWeight: '700',
  },
  topTabLabel: {
    fontSize: 8,
    letterSpacing: 1.4,
    fontWeight: '700',
  },
  tabOn: {
    color: '#ff6b00',
  },
  tabOff: {
    color: '#444444',
  },
});
