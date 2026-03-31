import { Activity } from "lucide-react";

interface PacketStatsProps {
  received: number;
  lost: number;
  lossPercentage: number;
}

export function PacketStats({ received, lost, lossPercentage }: PacketStatsProps) {
  const lossColor =
    lossPercentage > 5
      ? "text-[#ff3d3d]"
      : lossPercentage > 1
      ? "text-[#ffab00]"
      : "text-[#00e676]";

  return (
    <div className="bg-[#1a1a1e] rounded-sm border border-[#2a2a2e] overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#2a2a2e] bg-[#141416]">
        <div className="w-[3px] h-4 bg-[#ff6b00] rounded-full" />
        <Activity className="w-3.5 h-3.5 text-[#ff6b00]" />
        <span className="text-[11px] text-[#888] tracking-[0.15em] uppercase font-[Inter]">
          Telemetry
        </span>
      </div>
      <div className="grid grid-cols-3 gap-[1px] bg-[#2a2a2e]">
        <div className="bg-[#1a1a1e] p-3 text-center">
          <div className="text-[20px] text-[#e0e0e0] font-[JetBrains_Mono] tabular-nums tracking-tight">
            {received.toLocaleString()}
          </div>
          <div className="text-[8px] text-[#555] tracking-[0.2em] uppercase mt-1 font-[Inter]">
            Received
          </div>
        </div>
        <div className="bg-[#1a1a1e] p-3 text-center">
          <div className="text-[20px] text-[#ff3d3d] font-[JetBrains_Mono] tabular-nums tracking-tight">
            {lost.toLocaleString()}
          </div>
          <div className="text-[8px] text-[#555] tracking-[0.2em] uppercase mt-1 font-[Inter]">
            Lost
          </div>
        </div>
        <div className="bg-[#1a1a1e] p-3 text-center">
          <div className={`text-[20px] font-[JetBrains_Mono] tabular-nums tracking-tight ${lossColor}`}>
            {lossPercentage.toFixed(1)}
            <span className="text-[11px] text-[#555]">%</span>
          </div>
          <div className="text-[8px] text-[#555] tracking-[0.2em] uppercase mt-1 font-[Inter]">
            Loss
          </div>
        </div>
      </div>
    </div>
  );
}
