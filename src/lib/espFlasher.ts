import { ESPLoader, Transport } from "esptool-js";
import type { IEspLoaderTerminal } from "esptool-js";
import type { EspWebToolsManifest, FlashStage } from "../types/firmware";

export interface WebSerialSupportInfo {
  supported: boolean;
  isMobile: boolean;
  reason: string | null;
}

/**
 * Kiểm tra trình duyệt máy tính có hỗ trợ Web Serial API (Chrome / Edge Desktop).
 */
export function checkWebSerialSupport(): WebSerialSupportInfo {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      supported: false,
      isMobile: false,
      reason: "Cần dùng Chrome hoặc Edge trên máy tính",
    };
  }

  const ua = navigator.userAgent || "";
  const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    ua
  );

  if (isMobile) {
    return {
      supported: false,
      isMobile: true,
      reason: "Cần dùng Chrome hoặc Edge trên máy tính",
    };
  }

  if (!("serial" in navigator) || !navigator.serial) {
    return {
      supported: false,
      isMobile: false,
      reason: "Cần dùng Chrome hoặc Edge trên máy tính",
    };
  }

  if (!window.isSecureContext) {
    return {
      supported: false,
      isMobile: false,
      reason: "Web Serial API yêu cầu kết nối HTTPS hoặc localhost",
    };
  }

  return {
    supported: true,
    isMobile: false,
    reason: null,
  };
}

export interface FlashCallbacks {
  onStage: (stage: FlashStage, message: string, detail?: string) => void;
  onProgress: (percent: number, message?: string) => void;
  onChipDetected: (chipName: string) => void;
  onLog: (line: string) => void;
}

export class MissingBinaryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingBinaryError";
  }
}

/**
 * Kiểm tra xem buffer tải về có phải trang HTML fallback (SPA 404) thay vì file .bin thật không.
 */
function looksLikeHtmlFallback(bytes: Uint8Array, contentType: string | null): boolean {
  if (contentType && contentType.toLowerCase().includes("text/html")) {
    return true;
  }
  if (bytes.length < 16) {
    return true;
  }
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.slice(0, 64))
    .trimStart()
    .toLowerCase();
  return head.startsWith("<!doctype") || head.startsWith("<html");
}

function normalizeChipFamily(chip: string): string {
  return chip.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Tải manifest.json chuẩn ESP Web Tools và các file .bin đi kèm.
 */
export async function loadFirmwareFromManifest(
  manifestPath: string,
  expectedChip: string,
  onLog: (line: string) => void
): Promise<{ address: number; data: Uint8Array }[]> {
  onLog(`Đang tải manifest: ${manifestPath}`);
  const manifestRes = await fetch(manifestPath, { cache: "no-store" });
  if (!manifestRes.ok) {
    throw new Error(`Không tải được manifest.json (mã lỗi HTTP ${manifestRes.status}).`);
  }

  const manifest: EspWebToolsManifest = await manifestRes.json();
  if (!manifest.builds || manifest.builds.length === 0) {
    throw new Error("Tệp manifest.json không chứa cấu hình bản dựng (builds).");
  }

  const normalizedTarget = normalizeChipFamily(expectedChip);
  const selectedBuild =
    manifest.builds.find(
      (build) => normalizeChipFamily(build.chipFamily) === normalizedTarget
    ) || manifest.builds[0];

  const baseUrl = new URL(manifestPath, window.location.origin);
  const fileArray: { address: number; data: Uint8Array }[] = [];

  for (const part of selectedBuild.parts) {
    const partUrl = new URL(part.path, baseUrl).toString();
    onLog(`Đang tải tệp nhị phân: ${part.path} (offset 0x${part.offset.toString(16)})`);
    const binRes = await fetch(partUrl, { cache: "no-store" });

    if (!binRes.ok) {
      throw new MissingBinaryError(
        `Chưa có tệp ${part.path} trong public/firmware. Hãy chạy "npm run build:firmware" trên máy có cài arduino-cli hoặc đẩy code lên GitHub để Actions biên dịch tự động.`
      );
    }

    const buffer = await binRes.arrayBuffer();
    const bytes = new Uint8Array(buffer);

    if (looksLikeHtmlFallback(bytes, binRes.headers.get("content-type"))) {
      throw new MissingBinaryError(
        `Chưa tìm thấy tệp nhị phân hợp lệ (${part.path}). Bạn cần biên dịch firmware trước bằng lệnh "npm run build:firmware", hoặc chọn tệp .bin có sẵn trên máy để nạp ngay.`
      );
    }

    onLog(`Đã tải ${part.path}: ${(bytes.length / 1024).toFixed(1)} KB`);
    fileArray.push({
      address: part.offset,
      data: bytes,
    });
  }

  return fileArray;
}

/**
 * Chuyển đổi lỗi kỹ thuật từ Web Serial / esptool-js sang thông báo tiếng Việt dễ hiểu.
 */
export function formatFlashErrorVietnamese(error: unknown): {
  title: string;
  detail: string;
} {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();

  if (lower.includes("failed to open serial port") || lower.includes("networkerror")) {
    return {
      title: "Không thể mở cổng Serial",
      detail:
        "Cổng COM đang được sử dụng bởi ứng dụng khác (như Arduino IDE, PlatformIO hoặc Serial Monitor). Hãy đóng các phần mềm đó rồi thử lại.",
    };
  }

  if (
    lower.includes("failed to connect") ||
    lower.includes("timed out") ||
    lower.includes("timeout") ||
    lower.includes("no serial data")
  ) {
    return {
      title: "Không kết nối được với ESP32",
      detail:
        "Bo mạch chưa vào chế độ nạp (Download Mode). Hãy nhấn giữ nút BOOT trên ESP32, bấm thử lại và chỉ thả nút BOOT khi thấy tiến trình bắt đầu chạy.",
    };
  }

  if (lower.includes("device has been lost") || lower.includes("disconnected")) {
    return {
      title: "Mất kết nối USB giữa chừng",
      detail:
        "Cáp USB có thể bị lỏng hoặc không đủ nguồn. Hãy kiểm tra lại dây cáp dữ liệu và cắm vào cổng USB trực tiếp trên máy tính.",
    };
  }

  return {
    title: "Nạp firmware không thành công",
    detail: raw,
  };
}

/**
 * Thực hiện nạp mảng file .bin vào ESP32 qua Web Serial API bằng esptool-js.
 */
export async function flashEsp32Files(
  port: SerialPort,
  fileArray: { address: number; data: Uint8Array }[],
  options: { eraseAll: boolean; baudrate?: number },
  callbacks: FlashCallbacks
): Promise<void> {
  const baudrate = options.baudrate ?? 460800;
  let transport: Transport | null = null;

  const terminal: IEspLoaderTerminal = {
    clean() {
      // Giữ lịch sử log để người dùng tiện kiểm tra
    },
    writeLine(data: string) {
      const cleaned = data.trim();
      if (cleaned) callbacks.onLog(cleaned);
    },
    write(data: string) {
      const cleaned = data.replace(/\r/g, "").trim();
      if (cleaned) callbacks.onLog(cleaned);
    },
  };

  try {
    callbacks.onStage(
      "connecting",
      "Đang kết nối với bo mạch ESP32...",
      "Nếu quá trình kết nối chờ quá 5 giây, hãy nhấn giữ nút BOOT trên mạch."
    );
    callbacks.onProgress(5);

    transport = new Transport(port, false);

    const loader = new ESPLoader({
      transport,
      baudrate,
      romBaudrate: 115200,
      terminal,
    });

    const chipName = await loader.main();
    callbacks.onChipDetected(chipName);
    callbacks.onLog(`Phát hiện chip: ${chipName}`);
    callbacks.onProgress(15);

    if (options.eraseAll) {
      callbacks.onStage(
        "erasing",
        "Đang xóa toàn bộ bộ nhớ flash cũ...",
        "Quá trình xóa có thể mất từ 5 đến 12 giây."
      );
      callbacks.onProgress(20);
    }

    const totalBytes = fileArray.reduce((sum, item) => sum + item.data.length, 0);
    const writtenPerFile = new Array<number>(fileArray.length).fill(0);

    callbacks.onStage(
      "flashing",
      "Đang nạp firmware vào ESP32...",
      "Vui lòng không rút cáp USB cho đến khi hoàn tất."
    );

    await loader.writeFlash({
      fileArray,
      flashSize: "keep",
      flashMode: "keep",
      flashFreq: "keep",
      eraseAll: options.eraseAll,
      compress: true,
      reportProgress(fileIndex: number, written: number, total: number) {
        writtenPerFile[fileIndex] = written;
        const writtenSum = writtenPerFile.reduce((acc, v) => acc + v, 0);
        const ratio = totalBytes > 0 ? writtenSum / totalBytes : written / Math.max(total, 1);
        const mappedPercent = Math.min(96, Math.max(20, Math.round(20 + ratio * 76)));
        callbacks.onProgress(
          mappedPercent,
          `Đang nạp firmware vào ESP32 (${Math.round(ratio * 100)}%)...`
        );
      },
    });

    callbacks.onStage(
      "resetting",
      "Đang khởi động lại bo mạch ESP32...",
      "Hoàn tất ghi dữ liệu và xác minh bộ nhớ."
    );
    callbacks.onProgress(98);

    try {
      await loader.after("hard_reset");
    } catch {
      callbacks.onLog("Đã gửi tín hiệu khởi động lại. Nếu mạch chưa chạy, hãy bấm nút EN/RST.");
    }

    callbacks.onProgress(100);
    callbacks.onStage(
      "success",
      "Nạp firmware thành công!",
      `Đã ghi ${(totalBytes / 1024).toFixed(1)} KB vào ${chipName}. Bo mạch đang khởi động chương trình mới.`
    );
  } finally {
    if (transport) {
      try {
        await transport.disconnect();
      } catch {
        // Bỏ qua lỗi khi đóng cổng đã ngắt trước đó
      }
    }
  }
}
