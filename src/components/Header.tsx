import { Moon, Sun } from "lucide-react";

interface HeaderProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
}

export function Header({ theme, onToggleTheme }: HeaderProps) {
  const isDark = theme === "dark";

  return (
    <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line brand logo & wordmark */}
        <a
          href="#"
          className="inline-flex items-center gap-2.5 font-editorial text-xl font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors duration-150 hover:text-[var(--accent-text)]"
        >
          <img
            src="/ndh-esp-logo.svg"
            alt=""
            aria-hidden="true"
            className="h-7 w-7 shrink-0 object-contain"
          />
          <span>NDH ESP</span>
        </a>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="Điều hướng chính"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--text-secondary)]"
        >
          <a
            href="#huong-dan"
            className="whitespace-nowrap shrink-0 py-1 underline-offset-4 transition-colors duration-150 hover:text-[var(--text-primary)] hover:underline"
          >
            Hướng dẫn
          </a>
          <a
            href="#danh-muc"
            className="whitespace-nowrap shrink-0 py-1 underline-offset-4 transition-colors duration-150 hover:text-[var(--text-primary)] hover:underline"
          >
            Danh mục
          </a>
          <a
            href="#ghi-chu"
            className="whitespace-nowrap shrink-0 py-1 underline-offset-4 transition-colors duration-150 hover:text-[var(--text-primary)] hover:underline"
          >
            Ghi chú kỹ thuật
          </a>
        </nav>

        {/* Zone 3: Single theme switch control */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
            aria-pressed={isDark}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            {isDark ? (
              <>
                <Sun className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Sáng</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4 text-[var(--accent-text)]" aria-hidden="true" />
                <span>Tối</span>
              </>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
