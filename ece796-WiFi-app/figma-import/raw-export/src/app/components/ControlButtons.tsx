import { Play, Square, FileDown } from "lucide-react";

interface ControlButtonsProps {
  isStreaming: boolean;
  isRecording: boolean;
  onStartStream: () => void;
  onStopStream: () => void;
  onRecordCsv: () => void;
}

export function ControlButtons({
  isStreaming,
  isRecording,
  onStartStream,
  onStopStream,
  onRecordCsv,
}: ControlButtonsProps) {
  return (
    <div className="flex gap-1.5">
      <button
        onClick={onStartStream}
        disabled={isStreaming}
        className={`flex-1 flex items-center justify-center gap-1.5 py-3 rounded-sm text-[10px] tracking-[0.15em] uppercase font-[Inter] transition-all border ${
          isStreaming
            ? "bg-[#00e676] text-[#0a0a0a] border-[#00e676] shadow-[0_0_20px_rgba(0,230,118,0.25)]"
            : "bg-[#1a1a1e] text-[#00e676] border-[#00e676]/30 hover:bg-[#00e676]/10 hover:border-[#00e676]/60"
        }`}
      >
        <Play className="w-3 h-3" />
        Start
      </button>
      <button
        onClick={onStopStream}
        disabled={!isStreaming}
        className={`flex-1 flex items-center justify-center gap-1.5 py-3 rounded-sm text-[10px] tracking-[0.15em] uppercase font-[Inter] transition-all border ${
          !isStreaming
            ? "bg-[#1a1a1e] text-[#444] border-[#2a2a2e]"
            : "bg-[#1a1a1e] text-[#ff3d3d] border-[#ff3d3d]/30 hover:bg-[#ff3d3d]/10 hover:border-[#ff3d3d]/60"
        }`}
      >
        <Square className="w-3 h-3" />
        Stop
      </button>
      <button
        onClick={onRecordCsv}
        className={`flex-1 flex items-center justify-center gap-1.5 py-3 rounded-sm text-[10px] tracking-[0.15em] uppercase font-[Inter] transition-all border ${
          isRecording
            ? "bg-[#2979ff] text-white border-[#2979ff] shadow-[0_0_20px_rgba(41,121,255,0.25)]"
            : "bg-[#1a1a1e] text-[#2979ff] border-[#2979ff]/30 hover:bg-[#2979ff]/10 hover:border-[#2979ff]/60"
        }`}
      >
        <FileDown className="w-3 h-3" />
        {isRecording ? "Rec" : "Record"}
      </button>
    </div>
  );
}
