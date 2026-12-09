export interface FirmwareProgram {
  id: string;
  name: string;
  version: string;
  description: string;
  chip: string;
  fqbn?: string;
  manifestPath: string;
  sourceFile: string;
  compiled: boolean;
  sizeBytes: number;
  updatedAt: string;
}

export interface FirmwareCatalogResponse {
  generatedAt: string;
  programs: FirmwareProgram[];
}

export interface EspWebToolsPart {
  path: string;
  offset: number;
}

export interface EspWebToolsBuild {
  chipFamily: string;
  parts: EspWebToolsPart[];
}

export interface EspWebToolsManifest {
  name: string;
  version: string;
  new_install_prompt_erase?: boolean;
  builds: EspWebToolsBuild[];
}

export type FlashStage =
  | "idle"
  | "downloading"
  | "connecting"
  | "erasing"
  | "flashing"
  | "resetting"
  | "success"
  | "missing-binary"
  | "error";

export interface FlashProgressState {
  stage: FlashStage;
  percent: number;
  message: string;
  detail?: string;
  chipDetected?: string;
  logs: string[];
}
