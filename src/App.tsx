import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { FlashModal } from "./components/FlashModal";
import { Header } from "./components/Header";
import { ProgramCard } from "./components/ProgramCard";
import { SourceCodeModal } from "./components/SourceCodeModal";
import {
  checkWebSerialSupport,
  flashEsp32Files,
  formatFlashErrorVietnamese,
  loadFirmwareFromManifest,
  MissingBinaryError,
} from "./lib/espFlasher";
import type {
  FirmwareCatalogResponse,
  FirmwareProgram,
  FlashProgressState,
} from "./types/firmware";

const THEME_STORAGE_KEY = "esp32-flash-theme";

const sketchModules = import.meta.glob("/esp32-code/**/*.ino", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

const INITIAL_FLASH_STATE: FlashProgressState = {
  stage: "idle",
  percent: 0,
  message: "",
  logs: [],
};

const QUICK_STEPS = [
  {
    number: "01",
    title: "Cắm ESP32 bằng cáp USB",
    description:
      "Kết nối bo mạch ESP32 vào máy tính bằng cáp USB hỗ trợ truyền dữ liệu.",
  },
  {
    number: "02",
    title: "Bấm nút Nạp code",
    description:
      "Chọn chương trình bạn muốn cài đặt trong danh mục bên dưới và nhấn Nạp code.",
  },
  {
    number: "03",
    title: "Chọn cổng COM & chờ nạp",
    description:
      "Chọn cổng Serial tương ứng trong hộp thoại trình duyệt và giữ kết nối đến khi đạt 100%.",
  },
];

export default function App() {
  // Chế độ Light là mặc định, KHÔNG tự theo hệ thống; chỉ đọc lại lựa chọn đã lưu trong localStorage
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  const [programs, setPrograms] = useState<FirmwareProgram[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedChip, setSelectedChip] = useState<string>("ALL");

  const [activeProgram, setActiveProgram] = useState<FirmwareProgram | null>(null);
  const [flashState, setFlashState] = useState<FlashProgressState>(INITIAL_FLASH_STATE);
  const [eraseAll, setEraseAll] = useState(false);

  const [sourceProgram, setSourceProgram] = useState<FirmwareProgram | null>(null);
  const [sourceCode, setSourceCode] = useState<string | null>(null);

  const activePortRef = useRef<SerialPort | null>(null);

  const webSerial = useMemo(() => checkWebSerialSupport(), []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }, [theme]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    setCatalogError(null);
    try {
      const response = await fetch("/firmware/programs.json", { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`Không thể tải danh sách firmware (HTTP ${response.status}).`);
      }
      const data: FirmwareCatalogResponse = await response.json();
      setPrograms(Array.isArray(data.programs) ? data.programs : []);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Không thể đọc tệp /firmware/programs.json.";
      setCatalogError(message);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const availableChips = useMemo(() => {
    const set = new Set(programs.map((item) => item.chip));
    return Array.from(set);
  }, [programs]);

  const visiblePrograms = useMemo(() => {
    if (selectedChip === "ALL") return programs;
    return programs.filter((item) => item.chip === selectedChip);
  }, [programs, selectedChip]);

  const appendLog = useCallback((line: string) => {
    setFlashState((prev) => ({
      ...prev,
      logs: [...prev.logs, line],
    }));
  }, []);

  const executeFlash = useCallback(
    async (
      program: FirmwareProgram,
      port: SerialPort,
      customBinary?: { address: number; data: Uint8Array }[]
    ) => {
      setFlashState({
        stage: "downloading",
        percent: 2,
        message: customBinary
          ? "Đang chuẩn bị tệp .bin từ máy tính..."
          : "Đang tải manifest và tệp firmware...",
        detail: "Vui lòng giữ cáp USB kết nối ổn định.",
        logs: [`Chương trình: ${program.name} (v${program.version})`],
      });

      try {
        const files =
          customBinary ??
          (await loadFirmwareFromManifest(
            program.manifestPath,
            program.chip,
            appendLog
          ));

        await flashEsp32Files(
          port,
          files,
          { eraseAll },
          {
            onStage(stage, message, detail) {
              setFlashState((prev) => ({
                ...prev,
                stage,
                message,
                detail,
              }));
            },
            onProgress(percent, message) {
              setFlashState((prev) => ({
                ...prev,
                percent,
                message: message ?? prev.message,
              }));
            },
            onChipDetected(chipDetected) {
              setFlashState((prev) => ({
                ...prev,
                chipDetected,
              }));
            },
            onLog: appendLog,
          }
        );
      } catch (error) {
        if (error instanceof MissingBinaryError) {
          setFlashState((prev) => ({
            ...prev,
            stage: "missing-binary",
            percent: 0,
            message: "Chưa tìm thấy tệp firmware.bin đã biên dịch",
            detail: error.message,
            logs: [...prev.logs, `Cảnh báo: ${error.message}`],
          }));
          return;
        }

        const formatted = formatFlashErrorVietnamese(error);
        setFlashState((prev) => ({
          ...prev,
          stage: "error",
          message: formatted.title,
          detail: formatted.detail,
          logs: [
            ...prev.logs,
            `Lỗi: ${error instanceof Error ? error.message : String(error)}`,
          ],
        }));
      }
    },
    [appendLog, eraseAll]
  );

  /**
   * Gọi navigator.serial.requestPort() NGAY trong sự kiện click để thỏa mãn quy tắc user gesture của Chrome/Edge.
   */
  const handleFlashProgram = useCallback(
    async (program: FirmwareProgram) => {
      if (!webSerial.supported || !navigator.serial) return;

      try {
        const port = await navigator.serial.requestPort();
        activePortRef.current = port;
        setActiveProgram(program);
        await executeFlash(program, port);
      } catch (error) {
        // Người dùng bấm Hủy trong hộp thoại chọn cổng COM của trình duyệt
        if (error instanceof DOMException && error.name === "NotFoundError") {
          return;
        }
        const formatted = formatFlashErrorVietnamese(error);
        setActiveProgram(program);
        setFlashState({
          stage: "error",
          percent: 0,
          message: formatted.title,
          detail: formatted.detail,
          logs: [error instanceof Error ? error.message : String(error)],
        });
      }
    },
    [executeFlash, webSerial.supported]
  );

  const handleRetryFlash = useCallback(async () => {
    if (!activeProgram || !navigator.serial) return;

    let port = activePortRef.current;
    if (!port) {
      try {
        port = await navigator.serial.requestPort();
        activePortRef.current = port;
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") {
          return;
        }
        return;
      }
    }

    await executeFlash(activeProgram, port);
  }, [activeProgram, executeFlash]);

  const handleFlashLocalBin = useCallback(
    async (file: File) => {
      if (!activeProgram || !navigator.serial) return;

      let port = activePortRef.current;
      if (!port) {
        try {
          port = await navigator.serial.requestPort();
          activePortRef.current = port;
        } catch {
          return;
        }
      }

      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      await executeFlash(activeProgram, port, [{ address: 0, data: bytes }]);
    },
    [activeProgram, executeFlash]
  );

  const handleCloseFlashModal = useCallback(() => {
    setActiveProgram(null);
    setFlashState(INITIAL_FLASH_STATE);
    activePortRef.current = null;
  }, []);

  const handleViewSource = useCallback(async (program: FirmwareProgram) => {
    setSourceProgram(program);
    setSourceCode(null);
    const key = `/${program.sourceFile}`;
    const loader = sketchModules[key];
    if (loader) {
      try {
        const content = await loader();
        setSourceCode(content);
      } catch {
        setSourceCode(null);
      }
    }
  }, []);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Header
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
      />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        {/* Editorial Hero / Masthead */}
        <section className="border-b border-[var(--border-hairline)] py-12 sm:py-16 lg:py-20">
          <div className="max-w-3xl">
            <h1
              className="font-editorial font-medium leading-[1.12] tracking-tight text-[var(--text-primary)]"
              style={{ fontSize: "clamp(2.25rem, 4.2vw, 3.5rem)" }}
            >
              Nạp firmware ESP32 trực tiếp từ trình duyệt.
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
              Thư viện chương trình mẫu cho bo mạch ESP32 sẵn sàng nạp qua Web Serial API —
              chỉ cần cắm cáp USB, chọn cổng COM và hoàn tất ngay trên máy tính mà không cần
              cài đặt công cụ lập trình.
            </p>
          </div>

          {/* Web Serial Unsupported Notice */}
          {!webSerial.supported && (
            <div
              role="alert"
              className="mt-8 flex items-start gap-3.5 rounded-[4px] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-5 py-4 text-[var(--warning-text)]"
            >
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div className="text-sm leading-relaxed">
                <p className="font-semibold">
                  Cần dùng Chrome hoặc Edge trên máy tính
                </p>
                <p className="mt-1 opacity-90">
                  Trình duyệt hoặc thiết bị hiện tại không hỗ trợ Web Serial API nên chức năng
                  nạp firmware đã được tạm khóa. Bạn vẫn có thể xem toàn bộ danh mục chương
                  trình và mã nguồn bên dưới.
                </p>
              </div>
            </div>
          )}

          {/* 3-Step Editorial Guide Strip */}
          <div
            id="huong-dan"
            className="mt-10 grid grid-cols-1 divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] md:grid-cols-3 md:divide-x md:divide-y-0"
          >
            {QUICK_STEPS.map((step) => (
              <div key={step.number} className="py-5 md:px-6 md:first:pl-0 md:last:pr-0">
                <span className="font-mono-tech text-xs font-medium text-[var(--accent-text)]">
                  Bước {step.number}
                </span>
                <h2 className="mt-1.5 font-sans text-base font-semibold text-[var(--text-primary)]">
                  {step.title}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Firmware Catalog Grid */}
        <section id="danh-muc" aria-labelledby="catalog-heading" className="py-12 sm:py-16">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <h2
                id="catalog-heading"
                className="font-editorial text-2xl font-medium tracking-tight text-[var(--text-primary)] sm:text-3xl"
              >
                Danh mục chương trình
              </h2>
              <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                {catalogLoading
                  ? "Đang tải danh sách firmware..."
                  : `${visiblePrograms.length} chương trình sẵn sàng trong kho /esp32-code`}
              </p>
            </div>

            {availableChips.length > 1 && (
              <div
                role="tablist"
                aria-label="Lọc theo dòng chip ESP32"
                className="flex flex-wrap items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedChip === "ALL"}
                  onClick={() => setSelectedChip("ALL")}
                  className={`min-h-[38px] rounded-[2px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    selectedChip === "ALL"
                      ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  Tất cả
                </button>
                {availableChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    role="tab"
                    aria-selected={selectedChip === chip}
                    onClick={() => setSelectedChip(chip)}
                    className={`font-mono-tech min-h-[38px] rounded-[2px] px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      selectedChip === chip
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>

          {catalogError ? (
            <div className="rounded-[4px] border border-[var(--danger-border)] bg-[var(--danger-bg)] p-6 text-[var(--danger-text)]">
              <p className="text-sm font-semibold">Không thể tải danh mục chương trình</p>
              <p className="mt-1 text-sm opacity-90">{catalogError}</p>
              <button
                type="button"
                onClick={() => void loadCatalog()}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-[4px] border border-[var(--danger-border)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Tải lại danh sách</span>
              </button>
            </div>
          ) : catalogLoading ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-64 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6"
                >
                  <div className="h-4 w-24 rounded-[2px] bg-[var(--bg-subtle)]" />
                  <div className="mt-6 h-6 w-3/4 rounded-[2px] bg-[var(--bg-subtle)]" />
                  <div className="mt-3 h-4 w-full rounded-[2px] bg-[var(--bg-subtle)]" />
                  <div className="mt-2 h-4 w-5/6 rounded-[2px] bg-[var(--bg-subtle)]" />
                </div>
              ))}
            </div>
          ) : visiblePrograms.length === 0 ? (
            <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-10 text-center">
              <p className="font-editorial text-lg text-[var(--text-primary)]">
                Chưa có chương trình nào trong danh mục.
              </p>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Thêm thư mục chứa tệp <span className="font-mono-tech">.ino</span> và{" "}
                <span className="font-mono-tech">program.json</span> vào{" "}
                <span className="font-mono-tech">/esp32-code</span> rồi chạy{" "}
                <span className="font-mono-tech">npm run build:firmware</span>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {visiblePrograms.map((program, idx) => (
                <ProgramCard
                  key={program.id}
                  program={program}
                  index={idx}
                  webSerialSupported={webSerial.supported}
                  onFlash={handleFlashProgram}
                  onViewSource={handleViewSource}
                />
              ))}
            </div>
          )}
        </section>

        {/* Technical Footnotes: Drivers & BOOT button */}
        <section
          id="ghi-chu"
          aria-labelledby="notes-heading"
          className="border-t border-[var(--border-hairline)] py-12 sm:py-16"
        >
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2
                id="notes-heading"
                className="font-editorial text-2xl font-medium text-[var(--text-primary)]"
              >
                Ghi chú kỹ thuật
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Hai lưu ý phổ biến nhất khi máy tính không nhận cổng COM hoặc ESP32 không tự
                chuyển sang chế độ nạp firmware.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:col-span-8">
              <div className="border-t border-[var(--border-hairline)] pt-4 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
                <h3 className="font-sans text-base font-semibold text-[var(--text-primary)]">
                  Driver USB-to-Serial (CP210x / CH340)
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Nếu hộp thoại chọn cổng của trình duyệt không hiện thiết bị, hãy kiểm tra IC
                  chuyển đổi USB trên mạch ESP32 và cài đúng driver{" "}
                  <span className="font-mono-tech text-[var(--text-primary)]">CP210x</span>{" "}
                  (Silicon Labs) hoặc{" "}
                  <span className="font-mono-tech text-[var(--text-primary)]">CH340</span>{" "}
                  (WCH). Đồng thời đảm bảo bạn đang dùng dây cáp USB có truyền dữ liệu, không
                  phải dây chỉ sạc.
                </p>
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-4 lg:border-t-0 lg:border-l lg:pl-8 lg:pt-0">
                <h3 className="font-sans text-base font-semibold text-[var(--text-primary)]">
                  Giữ nút BOOT khi không tự vào chế độ nạp
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Một số mạch ESP32 DevKit không tự động reset vào chế độ nạp. Khi thấy trạng
                  thái kết nối chờ lâu, hãy nhấn giữ nút{" "}
                  <span className="font-mono-tech text-[var(--text-primary)]">BOOT</span>{" "}
                  (hoặc <span className="font-mono-tech text-[var(--text-primary)]">IO0</span>),
                  bấm nhả nút{" "}
                  <span className="font-mono-tech text-[var(--text-primary)]">EN/RST</span>{" "}
                  một lần, rồi thả nút BOOT khi thanh tiến trình bắt đầu chạy.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[var(--border-hairline)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="inline-flex items-center gap-2">
            <img
              src="/ndh-esp-logo.svg"
              alt=""
              aria-hidden="true"
              className="h-5 w-5 shrink-0 object-contain"
            />
            <p className="font-editorial text-sm font-medium text-[var(--text-secondary)]">
              NDH ESP
            </p>
          </div>
          <p>
            Web Serial API · Biên dịch tự động từ thư mục{" "}
            <span className="font-mono-tech">/esp32-code</span> · Triển khai tĩnh trên Cloudflare Workers
          </p>
        </div>
      </footer>

      <FlashModal
        program={activeProgram}
        state={flashState}
        eraseAll={eraseAll}
        onEraseAllChange={setEraseAll}
        onRetry={() => void handleRetryFlash()}
        onFlashLocalBin={(file) => void handleFlashLocalBin(file)}
        onClose={handleCloseFlashModal}
      />

      <SourceCodeModal
        program={sourceProgram}
        code={sourceCode}
        onClose={() => {
          setSourceProgram(null);
          setSourceCode(null);
        }}
      />
    </div>
  );
}
