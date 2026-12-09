import { ArrowUpRight, Usb } from "lucide-react";
import type { FirmwareProgram } from "../types/firmware";

interface ProgramCardProps {
  program: FirmwareProgram;
  index: number;
  webSerialSupported: boolean;
  onFlash: (program: FirmwareProgram) => void;
  onViewSource: (program: FirmwareProgram) => void;
}

export function ProgramCard({
  program,
  index,
  webSerialSupported,
  onFlash,
  onViewSource,
}: ProgramCardProps) {
  const editorialIndex = String(index + 1).padStart(2, "0");

  return (
    <article className="group flex h-full flex-col justify-between rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 transition-[border-color,transform] duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--accent-border)]">
      <div>
        {/* Editorial index + chip metadata + crisp version badge */}
        <div className="mb-5 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3.5">
          <div className="flex items-center gap-2.5 text-xs text-[var(--text-muted)]">
            <span className="font-mono-tech text-sm font-medium text-[var(--text-primary)]">
              {editorialIndex}
            </span>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              /
            </span>
            <span className="font-mono-tech tracking-wide">{program.chip}</span>
          </div>

          <span className="font-mono-tech inline-flex items-center rounded-[2px] border border-[var(--accent-border)] bg-[var(--accent-tint)] px-2 py-0.5 text-xs font-medium text-[var(--accent-text)] whitespace-nowrap shrink-0">
            v{program.version}
          </span>
        </div>

        {/* Title & concise description */}
        <h3 className="font-editorial text-xl font-medium leading-snug text-[var(--text-primary)] transition-colors duration-150 group-hover:text-[var(--accent-text)]">
          {program.name}
        </h3>

        <p className="mt-2.5 line-clamp-2 text-[15px] leading-relaxed text-[var(--text-secondary)]">
          {program.description}
        </p>
      </div>

      {/* Bottom action row */}
      <div className="mt-6 flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] pt-4">
        <button
          type="button"
          onClick={() => onFlash(program)}
          disabled={!webSerialSupported}
          aria-label={`Nạp code cho ${program.name} phiên bản ${program.version}`}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-[4px] bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition-colors duration-150 hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
        >
          <Usb className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Nạp code</span>
        </button>

        <button
          type="button"
          onClick={() => onViewSource(program)}
          aria-label={`Xem mã nguồn ${program.name}`}
          className="inline-flex min-h-[44px] items-center gap-1 rounded-[4px] px-2.5 py-2 text-sm font-medium text-[var(--text-secondary)] whitespace-nowrap shrink-0 underline-offset-4 transition-colors duration-150 hover:text-[var(--accent-text)] hover:underline cursor-pointer"
        >
          <span>Mã .ino</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}
