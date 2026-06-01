export type Settings = {
  language: string | null;
  autoPaste: boolean;
  autoPasteDelayMs: number;
  autoPunctuation: boolean;
  hotkey: string;
};

const KEY = "GV_SETTINGS_V1";
const LEGACY_API_KEY = "GROQ_API_KEY";

const DEFAULTS: Settings = {
  language: null,
  autoPaste: true,
  autoPasteDelayMs: 180,
  autoPunctuation: true,
  hotkey: "Control+Space",
};

let cache: Settings | null = null;
const listeners = new Set<(s: Settings) => void>();

export function loadSettings(): Settings {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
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
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Settings> & { apiKey?: unknown };
      settingsKey = String(parsed.apiKey ?? "");
      delete parsed.apiKey;
      localStorage.setItem(KEY, JSON.stringify(sanitizeSettings(parsed)));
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
    language: sanitizeLanguage(value.language),
    autoPaste: value.autoPaste ?? DEFAULTS.autoPaste,
    autoPasteDelayMs: clampNumber(
      Number(value.autoPasteDelayMs ?? DEFAULTS.autoPasteDelayMs),
      50,
      500
    ),
    autoPunctuation: value.autoPunctuation ?? DEFAULTS.autoPunctuation,
    hotkey: String(value.hotkey || DEFAULTS.hotkey).trim() || DEFAULTS.hotkey,
  };
}

function sanitizeLanguage(value: unknown): string | null {
  const language = String(value ?? "").trim();
  return language || null;
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}
