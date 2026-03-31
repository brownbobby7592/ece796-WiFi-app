import { Cpu } from "lucide-react";

interface ImuData {
  ax: number; ay: number; az: number;
  gx: number; gy: number; gz: number;
  roll: number; pitch: number; yaw: number;
}

interface ImuDataDisplayProps {
  data: ImuData;
}

function SensorRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center justify-between py-[5px] border-b border-[#1e1e22] last:border-0">
      <span className="text-[10px] tracking-[0.15em] uppercase font-[Inter]" style={{ color }}>
        {label}
      </span>
      <span className="text-[16px] text-[#e0e0e0] font-[JetBrains_Mono] tabular-nums tracking-tight">
        {value >= 0 ? "+" : ""}{value.toFixed(2)}
      </span>
    </div>
  );
}

function SensorBlock({
  title,
  unit,
  accentColor,
  borderColor,
  rows,
}: {
  title: string;
  unit: string;
  accentColor: string;
  borderColor: string;
  rows: { label: string; value: number }[];
}) {
  return (
    <div
      className="bg-[#141416] rounded-sm p-3 border-l-[2px]"
      style={{ borderLeftColor: accentColor, borderTopColor: borderColor, borderRightColor: borderColor, borderBottomColor: borderColor }}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: accentColor }} />
          <span className="text-[9px] tracking-[0.2em] uppercase font-[Inter]" style={{ color: accentColor }}>
            {title}
          </span>
        </div>
        <span className="text-[8px] text-[#444] tracking-[0.1em] font-[JetBrains_Mono]">{unit}</span>
      </div>
      {rows.map((r) => (
        <SensorRow key={r.label} label={r.label} value={r.value} color={accentColor} />
      ))}
    </div>
  );
}

export function ImuDataDisplay({ data }: ImuDataDisplayProps) {
  return (
    <div className="bg-[#1a1a1e] rounded-sm border border-[#2a2a2e] overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#2a2a2e] bg-[#141416]">
        <div className="w-[3px] h-4 bg-[#ff6b00] rounded-full" />
        <Cpu className="w-3.5 h-3.5 text-[#ff6b00]" />
        <span className="text-[11px] text-[#888] tracking-[0.15em] uppercase font-[Inter]">
          IMU Data
        </span>
      </div>

      <div className="p-3 space-y-2">
        <SensorBlock
          title="Accelerometer"
          unit="m/s²"
          accentColor="#ff6b00"
          borderColor="#2a2a2e"
          rows={[
            { label: "aX", value: data.ax },
            { label: "aY", value: data.ay },
            { label: "aZ", value: data.az },
          ]}
        />
        <SensorBlock
          title="Gyroscope"
          unit="°/s"
          accentColor="#00e5ff"
          borderColor="#2a2a2e"
          rows={[
            { label: "gX", value: data.gx },
            { label: "gY", value: data.gy },
            { label: "gZ", value: data.gz },
          ]}
        />
        <SensorBlock
          title="Orientation"
          unit="deg"
          accentColor="#aa00ff"
          borderColor="#2a2a2e"
          rows={[
            { label: "Roll", value: data.roll },
            { label: "Pitch", value: data.pitch },
            { label: "Yaw", value: data.yaw },
          ]}
        />
      </div>
    </div>
  );
}
