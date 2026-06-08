export type CleanupMode = "off" | "light" | "smart";

export type GlossaryEntry = {
  from: string;
  to: string;
};

export type CleanupOptions = {
  mode: CleanupMode;
  autoPunctuation: boolean;
  glossary: GlossaryEntry[];
};

const FILLER_PATTERNS: RegExp[] = [
  /\b(tipo assim|tipo|né|ne|ah|hã|hum|entao|então|basicamente|literalmente)\b[\s,]*/gi,
  /\b(you know|like|um|uh|erm|basically|literally)\b[\s,]*/gi,
];

const PRESERVE_CASE_WORDS = new Set([
  "API",
  "CSS",
  "HTML",
  "HTTP",
  "HTTPS",
  "IPC",
  "JSON",
  "SQL",
  "UI",
  "URL",
]);

export function cleanupTranscript(raw: string, opts: CleanupOptions): string {
  const glossary = sanitizeGlossary(opts.glossary);
  let text = normalizeSpaces(raw);

  if (opts.mode !== "off") {
    text = removeRepeatedAdjacentWords(text);
    text = removeStutteredFragments(text);
    text = applyGlossary(text, glossary);
  }

  if (opts.mode === "light" || opts.mode === "smart") {
    text = removeFillers(text);
    text = normalizeSpaces(text);
  }

  if (opts.autoPunctuation) {
    text = endWithPunctuation(text);
  }

  return capitalizeFirst(text);
}

export function applyGlossary(raw: string, glossary: GlossaryEntry[]): string {
  return sanitizeGlossary(glossary).reduce(
    (text, entry) => replaceTerm(text, entry.from, entry.to),
    raw
  );
}

export function sanitizeGlossary(glossary: GlossaryEntry[]): GlossaryEntry[] {
  const seen = new Set<string>();
  const entries: GlossaryEntry[] = [];

  for (const entry of glossary) {
    const from = normalizeSpaces(String(entry.from ?? ""));
    const to = normalizeSpaces(String(entry.to ?? ""));
    const key = from.toLocaleLowerCase();
    if (!from || !to || seen.has(key)) continue;
    seen.add(key);
    entries.push({ from, to });
  }

  return entries.slice(0, 100);
}

export function normalizeSpaces(value: string): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function removeFillers(text: string): string {
  return FILLER_PATTERNS.reduce(
    (current, pattern) => current.replace(pattern, ""),
    text
  );
}

function removeRepeatedAdjacentWords(text: string): string {
  return text.replace(/\b([\p{L}\p{N}_-]+)([\s,.;:!?]+)\1\b/giu, "$1");
}

function removeStutteredFragments(text: string): string {
  return text.replace(/\b([\p{L}]{1,3})-\1([\p{L}]{2,})\b/giu, "$1$2");
}

function endWithPunctuation(text: string): string {
  if (!text) return text;
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function capitalizeFirst(text: string): string {
  if (!text) return text;

  const firstWord = text.match(/^[\p{L}\p{N}_-]+/u)?.[0] ?? "";
  if (PRESERVE_CASE_WORDS.has(firstWord)) return text;

  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

function replaceTerm(text: string, from: string, to: string): string {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{N}_])`, "giu");

  return text.replace(pattern, (_match, prefix: string) => `${prefix}${to}`);
}
