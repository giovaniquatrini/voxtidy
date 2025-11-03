export type Settings = {
  apiKey: string;
  language: string | null; // "pt" | "en" | null => auto
  autoPaste: boolean;
  autoPasteDelayMs: number; // 150..300
  autoPunctuation: boolean;
  hotkey: string; // "Control+Space" etc
};

const KEY = "GV_SETTINGS_V1";

const DEFAULTS: Settings = {
  apiKey: localStorage.getItem("GROQ_API_KEY") || "", // compat inicial
  // model: "whisper-large-v3", // Removido - agora é uma constante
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
      cache = DEFAULTS;
      return cache;
    }
    const parsed = JSON.parse(raw) as Partial<Settings>;
    cache = { ...DEFAULTS, ...parsed };
    return cache;
  } catch {
    cache = DEFAULTS;
    return cache;
  }
}

export function saveSettings(next: Settings): void {
  cache = { ...next };
  localStorage.setItem(KEY, JSON.stringify(cache));
  listeners.forEach((fn) => {
    if (cache) {
      fn(cache);
    }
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
