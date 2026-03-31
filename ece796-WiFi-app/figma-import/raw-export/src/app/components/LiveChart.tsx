import { BarChart3 } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  ResponsiveContainer,
  Legend,
} from "recharts";

interface ChartDataPoint {
  idx: number;
  time: number;
  ax: number;
  ay: number;
  az: number;
  gx: number;
  gy: number;
  gz: number;
}

interface LiveChartProps {
  data: ChartDataPoint[];
  activeLines: string[];
}

const lineConfig: { key: string; color: string; label: string }[] = [
  { key: "ax", color: "#ff6b00", label: "aX" },
  { key: "ay", color: "#ff9100", label: "aY" },
  { key: "az", color: "#ffab40", label: "aZ" },
  { key: "gx", color: "#00e5ff", label: "gX" },
  { key: "gy", color: "#18ffff", label: "gY" },
  { key: "gz", color: "#84ffff", label: "gZ" },
];

export function LiveChart({ data, activeLines }: LiveChartProps) {
  return (
    <div className="bg-[#1a1a1e] rounded-sm border border-[#2a2a2e] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#2a2a2e] bg-[#141416]">
        <div className="flex items-center gap-2">
          <div className="w-[3px] h-4 bg-[#ff6b00] rounded-full" />
          <BarChart3 className="w-3.5 h-3.5 text-[#ff6b00]" />
          <span className="text-[11px] text-[#888] tracking-[0.15em] uppercase font-[Inter]">
            Live Plot
          </span>
        </div>
        <span className="text-[9px] text-[#444] font-[JetBrains_Mono] tracking-wider">
          {data.length} PTS
        </span>
      </div>

      <div className="p-3">
        <div className="h-[200px] bg-[#0e0e10] rounded-sm border border-[#222] p-2">
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={data}>
              <CartesianGrid strokeDasharray="2 4" stroke="#1e1e22" />
              <XAxis
                dataKey="idx"
                tick={{ fontSize: 8, fill: "#444", fontFamily: "JetBrains Mono" }}
                tickLine={false}
                axisLine={{ stroke: "#2a2a2e" }}
                tickFormatter={(_v, index) => {
                  const point = data[index];
                  return point ? `${(point.time / 1000).toFixed(0)}s` : "";
                }}
              />
              <YAxis
                tick={{ fontSize: 8, fill: "#444", fontFamily: "JetBrains Mono" }}
                tickLine={false}
                axisLine={{ stroke: "#2a2a2e" }}
                width={30}
              />
              <Legend
                iconType="plainline"
                iconSize={10}
                wrapperStyle={{
                  fontSize: "8px",
                  paddingTop: "4px",
                  fontFamily: "JetBrains Mono",
                  color: "#666",
                }}
              />
              {lineConfig
                .filter((l) => activeLines.includes(l.key))
                .map((l) => (
                  <Line
                    key={l.key}
                    type="monotone"
                    dataKey={l.key}
                    stroke={l.color}
                    strokeWidth={1.5}
                    dot={false}
                    name={l.label}
                    isAnimationActive={false}
                  />
                ))}
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Line indicators */}
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {lineConfig.map((l) => (
            <span
              key={l.key}
              className={`text-[8px] px-2 py-1 rounded-sm font-[JetBrains_Mono] tracking-wider border ${
                activeLines.includes(l.key)
                  ? "border-[#333] text-[#999] bg-[#141416]"
                  : "border-[#222] text-[#333]"
              }`}
            >
              <span
                className="inline-block w-2 h-[2px] mr-1 align-middle"
                style={{ backgroundColor: l.color }}
              />
              {l.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
