import { useState, useEffect, useCallback, useRef } from "react";
import { ConnectionSettings } from "./components/ConnectionSettings";
import { ControlButtons } from "./components/ControlButtons";
import { PacketStats } from "./components/PacketStats";
import { ImuDataDisplay } from "./components/ImuDataDisplay";
import { LiveChart } from "./components/LiveChart";
import { LogOutput } from "./components/LogOutput";
import type { LogEntry } from "./components/LogOutput";
import { Radio, Gauge, Settings } from "lucide-react";

function getTimestamp() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(
    now.getMinutes()
  ).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;
}

export default function App() {
  const [ipAddress, setIpAddress] = useState("192.168.4.1");
  const [tcpPort, setTcpPort] = useState("8080");
  const [udpPort, setUdpPort] = useState("8081");
  const [protocol, setProtocol] = useState<"TCP" | "UDP">("TCP");
  const [isConnected, setIsConnected] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);

  const [packetsReceived, setPacketsReceived] = useState(0);
  const [packetsLost, setPacketsLost] = useState(0);

  const [imuData, setImuData] = useState({
    ax: 0, ay: 0, az: 9.81,
    gx: 0, gy: 0, gz: 0,
    roll: 0, pitch: 0, yaw: 0,
  });

  const [chartData, setChartData] = useState<any[]>([]);
  const [activeLines] = useState(["ax", "ay", "az", "gx", "gy", "gz"]);
  const chartIndexRef = useRef(0);

  const [logs, setLogs] = useState<LogEntry[]>([
    { id: 0, timestamp: getTimestamp(), message: "ESP32-S3 IMU Monitor v2.1 initialized", type: "info" },
  ]);
  const logIdRef = useRef(1);

  const addLog = useCallback(
    (message: string, type: LogEntry["type"] = "info") => {
      setLogs((prev) => [
        ...prev.slice(-100),
        { id: logIdRef.current++, timestamp: getTimestamp(), message, type },
      ]);
    },
    []
  );

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);

  const startStreaming = useCallback(() => {
    setIsConnected(true);
    setIsStreaming(true);
    startTimeRef.current = Date.now();
    addLog(`Connecting → ${ipAddress}:${protocol === "TCP" ? tcpPort : udpPort} [${protocol}]`, "info");
    setTimeout(() => {
      addLog(`${protocol} socket established`, "success");
      addLog("IMU stream active @ 50 Hz", "success");
    }, 300);

    intervalRef.current = setInterval(() => {
      const t = Date.now() - startTimeRef.current;
      const freq = 0.002;
      const noise = () => (Math.random() - 0.5) * 0.3;

      const newData = {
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

      setImuData(newData);
      setPacketsReceived((p) => p + 1);
      if (Math.random() < 0.005) setPacketsLost((p) => p + 1);

      setChartData((prev) => {
        const idx = chartIndexRef.current++;
        const newPoint = {
          idx,
          time: t,
          ax: +newData.ax.toFixed(2),
          ay: +newData.ay.toFixed(2),
          az: +newData.az.toFixed(2),
          gx: +(newData.gx / 10).toFixed(2),
          gy: +(newData.gy / 10).toFixed(2),
          gz: +(newData.gz / 10).toFixed(2),
        };
        const updated = [...prev, newPoint];
        return updated.length > 100 ? updated.slice(-100) : updated;
      });
    }, 80);
  }, [ipAddress, tcpPort, udpPort, protocol, addLog]);

  const stopStreaming = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsStreaming(false);
    setIsConnected(false);
    addLog("Stream terminated", "warn");
    addLog("Socket closed", "info");
  }, [addLog]);

  const toggleRecording = useCallback(() => {
    setIsRecording((prev) => {
      if (!prev) addLog("CSV recording → imu_data.csv", "success");
      else addLog("Recording stopped. File saved.", "warn");
      return !prev;
    });
  }, [addLog]);

  useEffect(() => {
    return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
  }, []);

  const lossPercentage = packetsReceived > 0
    ? (packetsLost / (packetsReceived + packetsLost)) * 100
    : 0;

  const [activeTab, setActiveTab] = useState("monitor");

  return (
    <div className="min-h-screen bg-[#0e0e10] font-[Inter]">
      {/* Top Status Bar — dark racing strip */}
      <div className="bg-[#080809] px-4 py-1.5 flex items-center justify-between border-b border-[#1a1a1e]">
        <div className="flex items-center gap-2">
          <span className="text-[9px] text-[#555] tracking-[0.2em] uppercase font-[JetBrains_Mono]">
            ESP32-S3
          </span>
        </div>
        <div className="flex items-center gap-3">
          {isStreaming && (
            <span className="flex items-center gap-1.5">
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00e676] opacity-75" />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#00e676]" />
              </span>
              <span className="text-[9px] text-[#00e676] tracking-[0.2em] font-[JetBrains_Mono]">LIVE</span>
            </span>
          )}
          {isRecording && (
            <span className="flex items-center gap-1.5">
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#2979ff] opacity-75" />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#2979ff]" />
              </span>
              <span className="text-[9px] text-[#2979ff] tracking-[0.2em] font-[JetBrains_Mono]">REC</span>
            </span>
          )}
          {!isStreaming && !isRecording && (
            <span className="text-[9px] text-[#333] tracking-[0.2em] font-[JetBrains_Mono]">STANDBY</span>
          )}
        </div>
      </div>

      {/* App Header — McLaren-style precision bar */}
      <div className="bg-[#141416] border-b border-[#2a2a2e] px-4 py-3 flex items-center gap-3">
        <div className="w-9 h-9 rounded-sm bg-gradient-to-br from-[#ff6b00] to-[#ff3d00] flex items-center justify-center shadow-[0_0_16px_rgba(255,107,0,0.2)]">
          <Radio className="w-4 h-4 text-black" />
        </div>
        <div className="flex-1">
          <h1 className="text-[14px] text-[#e0e0e0] tracking-[0.05em] font-[Inter]">
            IMU DATA LOGGER
          </h1>
          <p className="text-[9px] text-[#555] tracking-[0.15em] font-[JetBrains_Mono]">
            {protocol} · PORT {protocol === "TCP" ? tcpPort : udpPort} · 50 HZ
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div
            className={`w-2 h-2 rounded-full transition-all ${
              isConnected
                ? "bg-[#00e676] shadow-[0_0_8px_rgba(0,230,118,0.5)]"
                : "bg-[#333]"
            }`}
          />
          <span className="text-[7px] text-[#444] tracking-[0.15em] font-[JetBrains_Mono] uppercase">
            {isConnected ? "Online" : "Offline"}
          </span>
        </div>
      </div>

      {/* Orange accent line */}
      <div className="h-[2px] bg-gradient-to-r from-[#ff6b00] via-[#ff3d00] to-transparent" />

      {/* Content */}
      <div className="max-w-[360px] mx-auto px-3 py-3 space-y-2 pb-20">
        {activeTab === "monitor" && (
          <>
            <ControlButtons
              isStreaming={isStreaming} isRecording={isRecording}
              onStartStream={startStreaming} onStopStream={stopStreaming}
              onRecordCsv={toggleRecording}
            />

            <PacketStats received={packetsReceived} lost={packetsLost} lossPercentage={lossPercentage} />

            <ImuDataDisplay data={imuData} />
          </>
        )}

        {activeTab === "analysis" && (
          <>
            <LiveChart data={chartData} activeLines={activeLines} />

            <LogOutput logs={logs} />
          </>
        )}

        {activeTab === "settings" && (
          <>
            <ConnectionSettings
              ipAddress={ipAddress} tcpPort={tcpPort} udpPort={udpPort}
              protocol={protocol} isConnected={isConnected}
              onIpChange={setIpAddress} onTcpPortChange={setTcpPort}
              onUdpPortChange={setUdpPort} onProtocolChange={setProtocol}
            />
          </>
        )}
      </div>

      {/* Bottom Nav — carbon-style */}
      <div className="fixed bottom-0 left-0 right-0 bg-[#111113] border-t border-[#2a2a2e]">
        <div className="h-[2px] bg-gradient-to-r from-transparent via-[#ff6b00]/30 to-transparent" />
        <div className="max-w-[360px] mx-auto flex items-center justify-around py-2.5">
          <button
            onClick={() => setActiveTab("monitor")}
            className={`flex flex-col items-center gap-1 transition-all ${
              activeTab === "monitor" ? "text-[#ff6b00]" : "text-[#444]"
            }`}
          >
            <Radio className="w-4 h-4" />
            <span className="text-[8px] tracking-[0.15em] uppercase font-[Inter]">Monitor</span>
            {activeTab === "monitor" && (
              <div className="w-1 h-1 rounded-full bg-[#ff6b00] shadow-[0_0_6px_rgba(255,107,0,0.5)]" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("analysis")}
            className={`flex flex-col items-center gap-1 transition-all ${
              activeTab === "analysis" ? "text-[#ff6b00]" : "text-[#444]"
            }`}
          >
            <Gauge className="w-4 h-4" />
            <span className="text-[8px] tracking-[0.15em] uppercase font-[Inter]">Analysis</span>
            {activeTab === "analysis" && (
              <div className="w-1 h-1 rounded-full bg-[#ff6b00] shadow-[0_0_6px_rgba(255,107,0,0.5)]" />
            )}
          </button>
          <button
            onClick={() => setActiveTab("settings")}
            className={`flex flex-col items-center gap-1 transition-all ${
              activeTab === "settings" ? "text-[#ff6b00]" : "text-[#444]"
            }`}
          >
            <Settings className="w-4 h-4" />
            <span className="text-[8px] tracking-[0.15em] uppercase font-[Inter]">Config</span>
            {activeTab === "settings" && (
              <div className="w-1 h-1 rounded-full bg-[#ff6b00] shadow-[0_0_6px_rgba(255,107,0,0.5)]" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}