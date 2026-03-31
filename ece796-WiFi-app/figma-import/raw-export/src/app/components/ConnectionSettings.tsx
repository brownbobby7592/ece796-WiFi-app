import { Wifi, WifiOff } from "lucide-react";

interface ConnectionSettingsProps {
  ipAddress: string;
  tcpPort: string;
  udpPort: string;
  protocol: "TCP" | "UDP";
  isConnected: boolean;
  onIpChange: (val: string) => void;
  onTcpPortChange: (val: string) => void;
  onUdpPortChange: (val: string) => void;
  onProtocolChange: (val: "TCP" | "UDP") => void;
}

export function ConnectionSettings({
  ipAddress,
  tcpPort,
  udpPort,
  protocol,
  isConnected,
  onIpChange,
  onTcpPortChange,
  onUdpPortChange,
  onProtocolChange,
}: ConnectionSettingsProps) {
  return (
    <div className="bg-[#1a1a1e] rounded-sm border border-[#2a2a2e] overflow-hidden">
      {/* Header bar with accent stripe */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#2a2a2e] bg-[#141416]">
        <div className="flex items-center gap-2">
          <div className="w-[3px] h-4 bg-[#ff6b00] rounded-full" />
          {isConnected ? (
            <Wifi className="w-3.5 h-3.5 text-[#00e676]" />
          ) : (
            <WifiOff className="w-3.5 h-3.5 text-[#555]" />
          )}
          <span className="text-[11px] text-[#888] tracking-[0.15em] uppercase font-[Inter]">
            Connection
          </span>
        </div>
        <span
          className={`text-[9px] tracking-[0.1em] uppercase px-2 py-0.5 rounded-sm font-[Inter] ${
            isConnected
              ? "bg-[#00e676]/10 text-[#00e676] border border-[#00e676]/20"
              : "bg-[#333] text-[#666] border border-[#333]"
          }`}
        >
          {isConnected ? "● Live" : "○ Offline"}
        </span>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <label className="text-[9px] text-[#666] tracking-[0.15em] uppercase mb-1.5 block font-[Inter]">
            ESP32 IP Address
          </label>
          <input
            type="text"
            value={ipAddress}
            onChange={(e) => onIpChange(e.target.value)}
            className="w-full bg-[#0e0e10] border border-[#2a2a2e] rounded-sm px-3 py-2.5 text-[13px] text-[#e0e0e0] font-[JetBrains_Mono] tracking-wider focus:outline-none focus:border-[#ff6b00] focus:shadow-[0_0_0_1px_rgba(255,107,0,0.15)] transition-all placeholder:text-[#444]"
            placeholder="192.168.4.1"
          />
        </div>

        <div className="flex gap-2">
          <div className="flex-1">
            <label className="text-[9px] text-[#666] tracking-[0.15em] uppercase mb-1.5 block font-[Inter]">
              TCP Port
            </label>
            <input
              type="text"
              value={tcpPort}
              onChange={(e) => onTcpPortChange(e.target.value)}
              className="w-full bg-[#0e0e10] border border-[#2a2a2e] rounded-sm px-3 py-2.5 text-[13px] text-[#e0e0e0] font-[JetBrains_Mono] tracking-wider focus:outline-none focus:border-[#ff6b00] focus:shadow-[0_0_0_1px_rgba(255,107,0,0.15)] transition-all placeholder:text-[#444]"
              placeholder="8080"
            />
          </div>
          <div className="flex-1">
            <label className="text-[9px] text-[#666] tracking-[0.15em] uppercase mb-1.5 block font-[Inter]">
              UDP Port
            </label>
            <input
              type="text"
              value={udpPort}
              onChange={(e) => onUdpPortChange(e.target.value)}
              className="w-full bg-[#0e0e10] border border-[#2a2a2e] rounded-sm px-3 py-2.5 text-[13px] text-[#e0e0e0] font-[JetBrains_Mono] tracking-wider focus:outline-none focus:border-[#ff6b00] focus:shadow-[0_0_0_1px_rgba(255,107,0,0.15)] transition-all placeholder:text-[#444]"
              placeholder="8081"
            />
          </div>
        </div>

        <div>
          <label className="text-[9px] text-[#666] tracking-[0.15em] uppercase mb-1.5 block font-[Inter]">
            Protocol
          </label>
          <div className="flex bg-[#0e0e10] rounded-sm border border-[#2a2a2e] p-[2px]">
            <button
              onClick={() => onProtocolChange("TCP")}
              className={`flex-1 py-2 rounded-sm text-[11px] tracking-[0.15em] uppercase font-[Inter] transition-all ${
                protocol === "TCP"
                  ? "bg-[#ff6b00] text-black shadow-[0_0_12px_rgba(255,107,0,0.3)]"
                  : "text-[#666] hover:text-[#999]"
              }`}
            >
              TCP
            </button>
            <button
              onClick={() => onProtocolChange("UDP")}
              className={`flex-1 py-2 rounded-sm text-[11px] tracking-[0.15em] uppercase font-[Inter] transition-all ${
                protocol === "UDP"
                  ? "bg-[#ff6b00] text-black shadow-[0_0_12px_rgba(255,107,0,0.3)]"
                  : "text-[#666] hover:text-[#999]"
              }`}
            >
              UDP
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
