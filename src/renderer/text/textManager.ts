export type TextOptions = {
  autoPunctuation: boolean;
};

function normalizeSpaces(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function endWithPunctuation(s: string): string {
  if (!s) return s;
  return /[.!?…]$/.test(s) ? s : s + ".";
}

function capitalizeFirst(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function postProcess(raw: string, opts: TextOptions): string {
  let t = normalizeSpaces(raw);

  // Remoção simples de "ééé", "ããã" (ruído comum)
  t = t.replace(/\b([aeiouáéíóúãõ])\1{1,}\b/gi, "$1");

  if (opts.autoPunctuation) {
    t = endWithPunctuation(t);
  }
  t = capitalizeFirst(t);
  return t;
}
