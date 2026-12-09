#!/usr/bin/env node
/**
 * Biên dịch toàn bộ sketch ESP32 trong /esp32-code thành firmware .bin gộp (offset 0x0),
 * tự động cài thư viện khai báo trong trường `libraries` của từng program.json,
 * sinh manifest.json theo chuẩn ESP Web Tools cho từng chương trình,
 * và sinh public/firmware/programs.json cho giao diện React.
 *
 * Cách dùng:
 *   node scripts/build-firmware.mjs                 # Biên dịch thật bằng arduino-cli
 *   node scripts/build-firmware.mjs --catalog-only  # Chỉ sinh manifest.json & programs.json (không cần arduino-cli)
 */

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const SOURCE_DIR = path.join(ROOT_DIR, "esp32-code");
const OUTPUT_DIR = path.join(ROOT_DIR, "public", "firmware");

const CATALOG_ONLY = process.argv.includes("--catalog-only");

/** Bản đồ chip -> FQBN mặc định của Arduino ESP32 Core */
const CHIP_FQBN_MAP = {
  ESP32: "esp32:esp32:esp32",
  "ESP32-S2": "esp32:esp32:esp32s2",
  "ESP32-S3": "esp32:esp32:esp32s3",
  "ESP32-C3": "esp32:esp32:esp32c3",
  "ESP32-C6": "esp32:esp32:esp32c6",
};

function runArduinoCli(args, description) {
  try {
    execFileSync("arduino-cli", args, { stdio: "inherit" });
  } catch (error) {
    const exitCode =
      typeof error?.status === "number" && error.status !== 0 ? error.status : 1;
    console.error(
      `\n[build-firmware] LỖI NGHIÊM TRỌNG khi ${description} (mã thoát ${exitCode}).`
    );
    console.error(`[build-firmware] Lệnh thất bại: arduino-cli ${args.join(" ")}`);
    process.exit(exitCode);
  }
}

function checkArduinoCli() {
  try {
    const version = execFileSync("arduino-cli", ["version"], {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    console.log(`[build-firmware] Đã tìm thấy: ${version}`);
  } catch {
    console.error(
      [
        "[build-firmware] Lỗi: Không tìm thấy lệnh `arduino-cli` trong PATH.",
        "Hãy cài đặt arduino-cli và core esp32:esp32 trước khi chạy `npm run build:firmware`:",
        "  1. Cài arduino-cli: https://arduino.github.io/arduino-cli/latest/installation/",
        "  2. Thêm URL board ESP32:",
        "     arduino-cli config set board_manager.additional_urls https://espressif.github.io/arduino-esp32/package_esp32_index.json",
        "  3. Cài core ESP32:",
        "     arduino-cli core update-index && arduino-cli core install esp32:esp32",
      ].join("\n")
    );
    process.exit(1);
  }
}

/**
 * Tách chuỗi khai báo thư viện dạng "LiquidCrystal I2C" hoặc "LiquidCrystal I2C@1.1.2".
 */
function parseLibrarySpec(rawSpec) {
  const trimmed = String(rawSpec || "").trim();
  const atIndex = trimmed.lastIndexOf("@");
  if (atIndex > 0) {
    return {
      spec: trimmed,
      name: trimmed.slice(0, atIndex).trim(),
      version: trimmed.slice(atIndex + 1).trim(),
    };
  }
  return {
    spec: trimmed,
    name: trimmed,
    version: null,
  };
}

/**
 * Lấy danh sách thư viện Arduino đã cài sẵn để tránh cài trùng lặp.
 * Trả về Map<lowercaseName, installedVersion>.
 */
function getInstalledLibraries() {
  const installed = new Map();
  try {
    const raw = execFileSync("arduino-cli", ["lib", "list", "--format", "json"], {
      encoding: "utf-8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.installed_libraries)
        ? parsed.installed_libraries
        : [];

    for (const item of list) {
      const lib = item?.library ?? item;
      if (lib?.name) {
        installed.set(String(lib.name).toLowerCase(), String(lib.version || ""));
      }
    }
  } catch {
    // Nếu chưa có thư viện nào được cài hoặc output trống, trả về Map rỗng
  }
  return installed;
}

/**
 * Cài các thư viện khai báo trong `program.libraries` nếu chưa có (hoặc khác phiên bản chỉ định).
 */
function ensureLibrariesInstalled(program, installedLibraries) {
  if (!Array.isArray(program.libraries) || program.libraries.length === 0) {
    return;
  }

  for (const rawSpec of program.libraries) {
    const { spec, name, version } = parseLibrarySpec(rawSpec);
    if (!name) continue;

    const key = name.toLowerCase();
    const existingVersion = installedLibraries.get(key);

    if (existingVersion !== undefined) {
      if (!version || existingVersion === version) {
        console.log(
          `[build-firmware] Thư viện "${name}" (${existingVersion || "đã cài"}) đã có sẵn — bỏ qua.`
        );
        continue;
      }
      console.log(
        `[build-firmware] Cập nhật thư viện "${name}" từ ${existingVersion} sang ${version}...`
      );
    } else {
      console.log(`[build-firmware] Đang cài thư viện "${spec}" cho '${program.id}'...`);
    }

    runArduinoCli(["lib", "install", spec], `cài thư viện "${spec}" cho '${program.id}'`);
    installedLibraries.set(key, version || "installed");
  }
}

function discoverPrograms() {
  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`Không tìm thấy thư mục nguồn: ${SOURCE_DIR}`);
  }

  const entries = fs
    .readdirSync(SOURCE_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name));

  const programs = [];

  for (const entry of entries) {
    const slug = entry.name;
    const programDir = path.join(SOURCE_DIR, slug);
    const metaPath = path.join(programDir, "program.json");
    const sketchPath = path.join(programDir, `${slug}.ino`);

    if (!fs.existsSync(metaPath)) {
      console.warn(`[build-firmware] Bỏ qua '${slug}': thiếu file program.json`);
      continue;
    }

    if (!fs.existsSync(sketchPath)) {
      console.warn(
        `[build-firmware] Bỏ qua '${slug}': thiếu file sketch '${slug}.ino'`
      );
      continue;
    }

    const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
    const chip = (meta.chip || "ESP32").toUpperCase();
    const fqbn = meta.fqbn || CHIP_FQBN_MAP[chip] || CHIP_FQBN_MAP.ESP32;
    const libraries = Array.isArray(meta.libraries)
      ? meta.libraries.map((lib) => String(lib).trim()).filter(Boolean)
      : [];

    programs.push({
      id: slug,
      name: meta.name || slug,
      version: meta.version || "1.0.0",
      description: meta.description || "",
      chip,
      fqbn,
      libraries,
      order: typeof meta.order === "number" ? meta.order : 999,
      sketchDir: programDir,
      sketchFile: `${slug}.ino`,
    });
  }

  programs.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  return programs;
}

function findMergedBinary(buildOutDir, slug) {
  const candidates = [
    path.join(buildOutDir, `${slug}.ino.merged.bin`),
    path.join(buildOutDir, `${slug}.merged.bin`),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  const files = fs.readdirSync(buildOutDir);
  const matched = files.find((file) => file.endsWith(".merged.bin"));
  return matched ? path.join(buildOutDir, matched) : null;
}

function compileSketch(program, targetDir) {
  const tempBuildDir = fs.mkdtempSync(path.join(os.tmpdir(), `esp32-${program.id}-`));

  try {
    console.log(
      `\n[build-firmware] Đang biên dịch '${program.name}' (${program.id}) cho ${program.fqbn}...`
    );

    runArduinoCli(
      [
        "compile",
        "--fqbn",
        program.fqbn,
        "--output-dir",
        tempBuildDir,
        program.sketchDir,
      ],
      `biên dịch sketch '${program.id}' (${program.fqbn})`
    );

    const mergedBin = findMergedBinary(tempBuildDir, program.id);
    if (!mergedBin) {
      console.error(
        `[build-firmware] Lỗi: Không tìm thấy file .merged.bin sau khi biên dịch '${program.id}'. Hãy đảm bảo đang dùng core esp32:esp32 >= 2.0.14 (khuyến nghị 3.x).`
      );
      process.exit(1);
    }

    const destBinPath = path.join(targetDir, "firmware.bin");
    fs.copyFileSync(mergedBin, destBinPath);

    const stats = fs.statSync(destBinPath);
    console.log(
      `[build-firmware] Hoàn tất '${program.id}' -> firmware.bin (${(
        stats.size / 1024
      ).toFixed(1)} KB)`
    );

    return {
      compiled: true,
      sizeBytes: stats.size,
    };
  } finally {
    fs.rmSync(tempBuildDir, { recursive: true, force: true });
  }
}

function writeManifest(program, targetDir) {
  const manifest = {
    name: program.name,
    version: program.version,
    new_install_prompt_erase: true,
    builds: [
      {
        chipFamily: program.chip,
        parts: [
          {
            path: "firmware.bin",
            offset: 0,
          },
        ],
      },
    ],
  };

  fs.writeFileSync(
    path.join(targetDir, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf-8"
  );
}

function main() {
  let installedLibraries = new Map();

  if (!CATALOG_ONLY) {
    checkArduinoCli();
    console.log("[build-firmware] Cập nhật chỉ mục core & thư viện Arduino...");
    runArduinoCli(["core", "update-index"], "cập nhật chỉ mục core (core update-index)");
    runArduinoCli(["lib", "update-index"], "cập nhật chỉ mục thư viện (lib update-index)");
    installedLibraries = getInstalledLibraries();
  }

  const programs = discoverPrograms();
  if (programs.length === 0) {
    console.error("[build-firmware] Không tìm thấy chương trình ESP32 nào trong /esp32-code.");
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  // Xóa thư mục firmware cũ không còn tồn tại trong /esp32-code
  const activeIds = new Set(programs.map((program) => program.id));
  for (const entry of fs.readdirSync(OUTPUT_DIR, { withFileTypes: true })) {
    if (entry.isDirectory() && !activeIds.has(entry.name)) {
      fs.rmSync(path.join(OUTPUT_DIR, entry.name), { recursive: true, force: true });
      console.log(`[build-firmware] Đã dọn thư mục firmware cũ: public/firmware/${entry.name}`);
    }
  }

  const catalog = [];
  const builtAt = new Date().toISOString();

  for (const program of programs) {
    const programOutDir = path.join(OUTPUT_DIR, program.id);
    fs.mkdirSync(programOutDir, { recursive: true });

    let compiled = false;
    let sizeBytes = 0;

    if (!CATALOG_ONLY) {
      ensureLibrariesInstalled(program, installedLibraries);
      const result = compileSketch(program, programOutDir);
      compiled = result.compiled;
      sizeBytes = result.sizeBytes;
    } else {
      const existingBin = path.join(programOutDir, "firmware.bin");
      if (fs.existsSync(existingBin)) {
        compiled = true;
        sizeBytes = fs.statSync(existingBin).size;
      }
    }

    writeManifest(program, programOutDir);

    catalog.push({
      id: program.id,
      name: program.name,
      version: program.version,
      description: program.description,
      chip: program.chip,
      fqbn: program.fqbn,
      manifestPath: `/firmware/${program.id}/manifest.json`,
      sourceFile: `esp32-code/${program.id}/${program.sketchFile}`,
      compiled,
      sizeBytes,
      updatedAt: builtAt,
    });
  }

  fs.writeFileSync(
    path.join(OUTPUT_DIR, "programs.json"),
    `${JSON.stringify({ generatedAt: builtAt, programs: catalog }, null, 2)}\n`,
    "utf-8"
  );

  console.log(
    `\n[build-firmware] Đã sinh public/firmware/programs.json (${catalog.length} chương trình).`
  );
}

main();
