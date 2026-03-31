import { Terminal } from "lucide-react";
import { useRef, useEffect } from "react";

interface LogEntry {
  id: number;
  timestamp: string;
  message: string;
  type: "info" | "error" | "success" | "warn";
}

interface LogOutputProps {
  logs: LogEntry[];
}

const typeColors: Record<string, string> = {
  info: "text-[#555]",
  error: "text-[#ff3d3d]",
  success: "text-[#00e676]",
  warn: "text-[#ffab00]",
};

const typePrefixes: Record<string, string> = {
  info: "INF",
  error: "ERR",
  success: " OK",
  warn: "WRN",
};

export function LogOutput({ logs }: LogOutputProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="bg-[#1a1a1e] rounded-sm border border-[#2a2a2e] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#2a2a2e] bg-[#141416]">
        <div className="flex items-center gap-2">
          <div className="w-[3px] h-4 bg-[#ff6b00] rounded-full" />
          <Terminal className="w-3.5 h-3.5 text-[#ff6b00]" />
          <span className="text-[11px] text-[#888] tracking-[0.15em] uppercase font-[Inter]">
            Console
          </span>
        </div>
        <span className="text-[9px] text-[#444] font-[JetBrains_Mono] tracking-wider">
          {logs.length} LOG
        </span>
      </div>

      <div
        ref={scrollRef}
        className="bg-[#0a0a0c] p-3 h-[150px] overflow-y-auto font-[JetBrains_Mono] border-t border-[#111]"
      >
        {logs.length === 0 ? (
          <div className="text-[#333] text-[10px]">
            &gt; awaiting connection_
          </div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className="flex gap-2 mb-[3px] leading-relaxed">
              <span className="text-[#333] text-[9px] shrink-0 tabular-nums">
                {log.timestamp}
              </span>
              <span className={`text-[9px] shrink-0 ${typeColors[log.type]}`}>
                [{typePrefixes[log.type]}]
              </span>
              <span className="text-[#777] text-[9px] break-all">
                {log.message}
              </span>
            </div>
          ))
        )}
        <span className="text-[#ff6b00] text-[9px] animate-pulse">_</span>
      </div>
    </div>
  );
}

export type { LogEntry };
