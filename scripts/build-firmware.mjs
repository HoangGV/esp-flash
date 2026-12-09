#!/usr/bin/env node
/**
 * Biên dịch toàn bộ sketch ESP32 trong /esp32-code thành firmware .bin gộp (offset 0x0),
 * sinh manifest.json theo chuẩn ESP Web Tools cho từng chương trình,
 * và sinh public/firmware/programs.json cho giao diện React.
 *
 * Cách dùng:
 *   node scripts/build-firmware.mjs               # Biên dịch thật bằng arduino-cli
 *   node scripts/build-firmware.mjs --catalog-only # Chỉ sinh manifest.json & programs.json (không cần arduino-cli)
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

    programs.push({
      id: slug,
      name: meta.name || slug,
      version: meta.version || "1.0.0",
      description: meta.description || "",
      chip,
      fqbn,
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
      `[build-firmware] Đang biên dịch '${program.name}' (${program.id}) cho ${program.fqbn}...`
    );

    execFileSync(
      "arduino-cli",
      [
        "compile",
        "--fqbn",
        program.fqbn,
        "--output-dir",
        tempBuildDir,
        program.sketchDir,
      ],
      { stdio: "inherit" }
    );

    const mergedBin = findMergedBinary(tempBuildDir, program.id);
    if (!mergedBin) {
      throw new Error(
        `Không tìm thấy file .merged.bin sau khi biên dịch '${program.id}'. Hãy đảm bảo bạn đang dùng esp32:esp32 core phiên bản >= 2.0.14 (khuyến nghị 3.x).`
      );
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
  if (!CATALOG_ONLY) {
    checkArduinoCli();
  }

  const programs = discoverPrograms();
  if (programs.length === 0) {
    console.error("[build-firmware] Không tìm thấy chương trình ESP32 nào trong /esp32-code.");
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const catalog = [];
  const builtAt = new Date().toISOString();

  for (const program of programs) {
    const programOutDir = path.join(OUTPUT_DIR, program.id);
    fs.mkdirSync(programOutDir, { recursive: true });

    let compiled = false;
    let sizeBytes = 0;

    if (!CATALOG_ONLY) {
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
    `[build-firmware] Đã sinh public/firmware/programs.json (${catalog.length} chương trình).`
  );
}

main();
