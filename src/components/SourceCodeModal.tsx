import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type { FirmwareProgram } from "../types/firmware";

interface SourceCodeModalProps {
  program: FirmwareProgram | null;
  code: string | null;
  onClose: () => void;
}

export function SourceCodeModal({ program, code, onClose }: SourceCodeModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!program) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [program, onClose]);

  if (!program) return null;

  const handleCopy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API có thể bị chặn trong môi trường hạn chế
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-4">
          <div className="min-w-0">
            <p className="font-mono-tech text-xs text-[var(--text-muted)]">
              {program.sourceFile} · {program.chip} · v{program.version}
            </p>
            <h2
              id="source-modal-title"
              className="font-editorial mt-1 text-xl font-medium text-[var(--text-primary)]"
            >
              {program.name}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              disabled={!code}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--success-text)]" aria-hidden="true" />
                  <span>Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sao chép</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ xem mã nguồn"
              className="inline-flex h-11 w-11 items-center justify-center rounded-[4px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="overflow-auto bg-[var(--bg-canvas)] p-6">
          {code ? (
            <pre className="font-mono-tech text-xs leading-relaxed text-[var(--text-primary)] sm:text-[13px]">
              <code>{code}</code>
            </pre>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">
              Không tìm thấy tệp mã nguồn cho chương trình này.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
