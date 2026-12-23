import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { MessageKey, UiLanguage } from "../shared/i18n";
import { t } from "./i18n";

export type CleanupMode = "off" | "light" | "smart";
export type GlossaryEntry = { from: string; to: string };

export type Settings = {
  uiLanguage: UiLanguage;
  language: string | null;
  autoPaste: boolean;
  autoPasteDelayMs: number;
  autoPunctuation: boolean;
  cleanupMode: CleanupMode;
  glossary: GlossaryEntry[];
  hotkey: string;
  microphone: string | null;
};

export type SettingsPage = {
  settings: Settings;
  apiKey: string;
  microphones: string[];
  startAtLogin: boolean;
  hotkeyActive: boolean;
};

/** Something the engine wants to say: a translated message or plain text. */
export type Message = { key?: MessageKey; text?: string };

export type OverlayState =
  | "idle"
  | "recording"
  | "sending"
  | "cleaning"
  | "pasting"
  | "done"
  | "error";

export function say(message: unknown): string {
  if (typeof message === "string") return message;
  const { key, text } = message as Message;
  return key ? t(key) : text ?? "";
}

export const engine = {
  overlayReady: (labels: { open: string; settings: string; quit: string }) =>
    invoke<Settings>("overlay_ready", labels),
  toggleDictation: () => invoke("toggle_dictation"),
  openSettings: () => invoke("open_settings"),
  loadSettings: () => invoke<SettingsPage>("load_settings"),
  saveSettings: (settings: Settings, apiKey: string, startAtLogin: boolean) =>
    invoke("save_settings", { settings, apiKey, startAtLogin }),
  previewMicrophone: (microphone: string | null) =>
    invoke("preview_microphone", { microphone }),
  previewLevel: () => invoke<number>("preview_level"),
};

type Events = {
  status: { state: OverlayState; detail: Message };
  level: number;
  toast: Message;
  "settings-changed": Settings;
};

export function on<K extends keyof Events>(
  name: K,
  handler: (payload: Events[K]) => void
): void {
  void listen<Events[K]>(name, (event) => handler(event.payload));
}
