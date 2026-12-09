import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileUp,
  Loader2,
  RotateCcw,
  X,
} from "lucide-react";
import type { FirmwareProgram, FlashProgressState } from "../types/firmware";

interface FlashModalProps {
  program: FirmwareProgram | null;
  state: FlashProgressState;
  eraseAll: boolean;
  onEraseAllChange: (value: boolean) => void;
  onRetry: () => void;
  onFlashLocalBin: (file: File) => void;
  onClose: () => void;
}

export function FlashModal({
  program,
  state,
  eraseAll,
  onEraseAllChange,
  onRetry,
  onFlashLocalBin,
  onClose,
}: FlashModalProps) {
  const [showLogs, setShowLogs] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logsEndRef = useRef<HTMLDivElement | null>(null);

  const isBusy =
    state.stage === "downloading" ||
    state.stage === "connecting" ||
    state.stage === "erasing" ||
    state.stage === "flashing" ||
    state.stage === "resetting";

  useEffect(() => {
    if (!program) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isBusy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [program, isBusy, onClose]);

  useEffect(() => {
    if (showLogs && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ block: "end" });
    }
  }, [state.logs, showLogs]);

  if (!program) return null;

  const isSuccess = state.stage === "success";
  const isError = state.stage === "error";
  const isMissingBinary = state.stage === "missing-binary";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flash-modal-title"
    >
      <div className="w-full max-w-lg rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="font-mono-tech">{program.chip}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tech text-[var(--accent-text)]">
                v{program.version}
              </span>
              {state.chipDetected && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tech">{state.chipDetected}</span>
                </>
              )}
            </div>
            <h2
              id="flash-modal-title"
              className="font-editorial mt-1 text-2xl font-medium leading-tight text-[var(--text-primary)]"
            >
              {program.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Đóng hộp thoại nạp firmware"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] border border-transparent text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-hairline)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 px-6 py-6">
          {/* Status Callout */}
          <div
            className={`rounded-[4px] border p-4 ${
              isSuccess
                ? "border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-text)]"
                : isError
                  ? "border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-text)]"
                  : isMissingBinary
                    ? "border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)]"
            }`}
            role="status"
            aria-live="polite"
          >
            <div className="flex items-start gap-3">
              {isSuccess ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              ) : isError || isMissingBinary ? (
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              ) : (
                <Loader2
                  className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-[var(--accent-text)]"
                  aria-hidden="true"
                />
              )}

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{state.message}</p>
                {state.detail && (
                  <p className="mt-1 text-sm leading-relaxed opacity-90">
                    {state.detail}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Progress Bar */}
          {!isMissingBinary && (
            <div>
              <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Tiến trình nạp firmware</span>
                <span className="font-mono-tech font-medium text-[var(--text-primary)]">
                  {state.percent}%
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-[2px] bg-[var(--bg-subtle)] border border-[var(--border-hairline)]"
                role="progressbar"
                aria-valuenow={state.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Phần trăm tiến trình nạp firmware"
              >
                <div
                  className="h-full transition-[width] duration-200 ease-out"
                  style={{
                    width: `${state.percent}%`,
                    backgroundColor: isError
                      ? "var(--danger-text)"
                      : isSuccess
                        ? "var(--success-text)"
                        : "var(--accent)",
                  }}
                />
              </div>
            </div>
          )}

          {/* Erase option when idle/error/missing-binary */}
          {!isBusy && !isSuccess && (
            <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-[4px] border border-[var(--border-hairline)] px-3.5 py-2.5 text-sm text-[var(--text-secondary)] hover:border-[var(--border-strong)]">
              <input
                type="checkbox"
                checked={eraseAll}
                onChange={(e) => onEraseAllChange(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
              <span>Xóa toàn bộ bộ nhớ flash cũ trước khi nạp mới</span>
            </label>
          )}

          {/* Fallback local .bin upload when binary hasn't been compiled yet */}
          {isMissingBinary && (
            <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Bạn có thể nạp ngay tệp <span className="font-mono-tech">.bin</span> đã biên dịch sẵn từ máy tính (offset <span className="font-mono-tech">0x0</span>):
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".bin"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    onFlashLocalBin(file);
                    event.target.value = "";
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[4px] bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[var(--accent-hover)] cursor-pointer"
              >
                <FileUp className="h-4 w-4" aria-hidden="true" />
                <span>Chọn tệp .bin từ máy tính để nạp</span>
              </button>
            </div>
          )}

          {/* Collapsible technical logs */}
          <div className="border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              onClick={() => setShowLogs((prev) => !prev)}
              aria-expanded={showLogs}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showLogs ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {showLogs ? "Ẩn nhật ký kỹ thuật" : "Xem nhật ký kỹ thuật"} ({state.logs.length})
              </span>
            </button>

            {showLogs && (
              <div className="mt-2 max-h-44 overflow-y-auto rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono-tech text-xs leading-relaxed text-[var(--text-secondary)]">
                {state.logs.length === 0 ? (
                  <p className="text-[var(--text-muted)]">Chưa có dữ liệu nhật ký.</p>
                ) : (
                  state.logs.map((line, idx) => (
                    <div key={idx} className="break-words">
                      {line}
                    </div>
                  ))
                )}
                <div ref={logsEndRef} />
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-hairline)] px-6 py-4">
          {(isError || isMissingBinary) && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Thử nạp lại</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            className={`inline-flex min-h-[44px] items-center justify-center rounded-[4px] px-5 py-2 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
              isSuccess
                ? "bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)]"
                : "border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
            }`}
          >
            {isBusy ? "Đang nạp..." : isSuccess ? "Hoàn tất" : "Đóng"}
          </button>
        </div>
      </div>
    </div>
  );
}
