import type { CleanupMode, GlossaryEntry } from "../../shared/textCleanup";
import type { UiLanguage } from "../../shared/i18n";

export type Settings = {
  uiLanguage: UiLanguage;
  language: string | null;
  autoPaste: boolean;
  autoPasteDelayMs: number;
  autoPunctuation: boolean;
  cleanupMode: CleanupMode;
  glossary: GlossaryEntry[];
  hotkey: string;
  micDeviceId: string | null;
};

const KEY = "VT_SETTINGS_V1";
const LEGACY_SETTINGS_KEY = "GV_SETTINGS_V1";
const LEGACY_API_KEY = "GROQ_API_KEY";

const DEFAULTS: Settings = {
  uiLanguage: "system",
  language: null,
  autoPaste: true,
  autoPasteDelayMs: 180,
  autoPunctuation: true,
  cleanupMode: "light",
  glossary: [],
  hotkey: "Control+Space",
  micDeviceId: null,
};

let cache: Settings | null = null;
const listeners = new Set<(s: Settings) => void>();

export function loadSettings(): Settings {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (!raw) {
      cache = { ...DEFAULTS };
      return cache;
    }
    const parsed = JSON.parse(raw) as Partial<Settings> & { apiKey?: unknown };
    cache = sanitizeSettings(parsed);
    return cache;
  } catch {
    cache = { ...DEFAULTS };
    return cache;
  }
}

export function saveSettings(next: Settings): void {
  cache = sanitizeSettings(next);
  localStorage.setItem(KEY, JSON.stringify(cache));
  listeners.forEach((fn) => {
    if (cache) fn(cache);
  });
}

export function updateSettings(patch: Partial<Settings>): Settings {
  const merged = { ...loadSettings(), ...patch };
  saveSettings(merged);
  return merged;
}

export function subscribe(fn: (s: Settings) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function consumeLegacyApiKey(): string {
  const legacyKey = localStorage.getItem(LEGACY_API_KEY) || "";
  let settingsKey = "";

  try {
    const raw = localStorage.getItem(KEY) || localStorage.getItem(LEGACY_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings> & { apiKey?: unknown };
      settingsKey = String(parsed.apiKey ?? "");
      delete parsed.apiKey;
      localStorage.setItem(KEY, JSON.stringify(sanitizeSettings(parsed)));
      localStorage.removeItem(LEGACY_SETTINGS_KEY);
      cache = null;
    }
  } catch {
    localStorage.removeItem(KEY);
    cache = null;
  }

  localStorage.removeItem(LEGACY_API_KEY);
  return legacyKey || settingsKey;
}

function sanitizeSettings(value: Partial<Settings>): Settings {
  return {
    uiLanguage: sanitizeUiLanguage(value.uiLanguage),
    language: sanitizeLanguage(value.language),
    autoPaste: value.autoPaste ?? DEFAULTS.autoPaste,
    autoPasteDelayMs: clampNumber(
      Number(value.autoPasteDelayMs ?? DEFAULTS.autoPasteDelayMs),
      50,
      500
    ),
    autoPunctuation: value.autoPunctuation ?? DEFAULTS.autoPunctuation,
    cleanupMode: sanitizeCleanupMode(value.cleanupMode),
    glossary: sanitizeGlossary(value.glossary),
    hotkey: String(value.hotkey || DEFAULTS.hotkey).trim() || DEFAULTS.hotkey,
    micDeviceId: sanitizeDeviceId(value.micDeviceId),
  };
}

function sanitizeDeviceId(value: unknown): string | null {
  const deviceId = String(value ?? "").trim();
  return deviceId || null;
}

function sanitizeUiLanguage(value: unknown): UiLanguage {
  return value === "en" || value === "pt-BR" || value === "es"
    ? value
    : "system";
}

function sanitizeLanguage(value: unknown): string | null {
  const language = String(value ?? "").trim();
  return language || null;
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function sanitizeCleanupMode(value: unknown): CleanupMode {
  return value === "off" || value === "smart" ? value : DEFAULTS.cleanupMode;
}

function sanitizeGlossary(value: unknown): GlossaryEntry[] {
  if (!Array.isArray(value)) return [];

  const entries: GlossaryEntry[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Partial<GlossaryEntry>;
    const from = String(entry.from ?? "").replace(/\s+/g, " ").trim();
    const to = String(entry.to ?? "").replace(/\s+/g, " ").trim();
    const key = from.toLocaleLowerCase();
    if (!from || !to || seen.has(key)) continue;
    seen.add(key);
    entries.push({ from, to });
  }

  return entries.slice(0, 100);
}
