import {
  consumeLegacyApiKey,
  loadSettings,
  updateSettings,
} from "./settings/store";
import type { CleanupMode, GlossaryEntry } from "./text/textManager";

type SettingsHandlers = {
  closeSettings: () => void;
  onSaved: () => void;
};

export async function mountSettings({ closeSettings, onSaved }: SettingsHandlers) {
  const modal = document.getElementById("gv-settings-modal");
  if (!modal) {
    console.error("Settings modal not found");
    return;
  }
  modal.innerHTML = "";

  const cfg = loadSettings();
  const savedApiKey = await loadApiKey();
  const startAtLoginState = await window.system.getStartAtLogin();

  const title = document.createElement("div");
  title.className = "gv-modal-title";
  title.textContent = "VoxTidy Settings";

  const apiKey = elInput("password", savedApiKey);
  apiKey.placeholder = "Groq API key";

  const hotkey = elInput("text", cfg.hotkey);
  const language = elInput("text", cfg.language ?? "");
  language.placeholder = "pt / en / empty";

  const cleanupMode = elSelect<CleanupMode>([
    ["light", "Light"],
    ["smart", "Smart"],
    ["off", "Off"],
  ]);
  cleanupMode.value = cfg.cleanupMode;

  const autoPaste = elCheckbox(cfg.autoPaste);
  const startAtLogin = elCheckbox(
    startAtLoginState.ok && startAtLoginState.enabled
  );
  startAtLogin.disabled =
    !startAtLoginState.ok || !startAtLoginState.available;
  if (startAtLogin.disabled) {
    startAtLogin.title = "Available in the packaged Windows app";
  }
  const delay = elNumber(cfg.autoPasteDelayMs, 50, 500, 10);
  const autoPunct = elCheckbox(cfg.autoPunctuation);
  const glossary = elTextarea(formatGlossary(cfg.glossary));

  const actions = document.createElement("div");
  actions.className = "gv-actions";
  const save = button("Save", "primary");
  const close = button("Close", "secondary");
  actions.append(save, close);

  modal.append(
    title,
    section("Core", [
      row("API key", apiKey),
      row("Hotkey", hotkey),
      row("Language", language),
      row("Auto paste", wrap(autoPaste)),
      row("Start with Windows", wrap(startAtLogin)),
      row("Paste delay", delay),
    ]),
    section("Cleanup", [
      row("Mode", cleanupMode),
      row("Punctuation", wrap(autoPunct)),
      row("Glossary", glossary),
    ]),
    actions
  );

  save.onclick = async () => {
    setSaving(true);
    try {
      const keyResult = await window.groqvoice.setApiKey(apiKey.value.trim());
      if ("error" in keyResult) {
        toast(keyResult.error);
        return;
      }

      const next = updateSettings({
        hotkey: hotkey.value.trim() || "Control+Space",
        language: language.value.trim() ? language.value.trim() : null,
        autoPaste: autoPaste.checked,
        autoPasteDelayMs: clamp(Number(delay.value), 50, 500),
        autoPunctuation: autoPunct.checked,
        cleanupMode: cleanupMode.value as CleanupMode,
        glossary: parseGlossary(glossary.value),
      });

      const hotkeyResult = await window.system.setHotkey(next.hotkey);
      if ("error" in hotkeyResult) {
        toast(hotkeyResult.error);
        return;
      }

      if (!startAtLogin.disabled) {
        const startupResult = await window.system.setStartAtLogin(
          startAtLogin.checked
        );
        if ("error" in startupResult) {
          toast(startupResult.error);
          return;
        }
      }

      closeSettings();
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  close.onclick = closeSettings;

  function section(label: string, rows: HTMLElement[]) {
    const fieldset = document.createElement("section");
    fieldset.className = "gv-section";
    const heading = document.createElement("div");
    heading.className = "gv-section-title";
    heading.textContent = label;
    fieldset.append(heading, ...rows);
    return fieldset;
  }

  function row(label: string, input: HTMLElement) {
    const r = document.createElement("label");
    r.className = "gv-row";
    const l = document.createElement("span");
    l.textContent = label;
    r.append(l, input);
    return r;
  }

  function elInput(type: string, value = "") {
    const input = document.createElement("input");
    input.className = "gv-input";
    input.type = type;
    input.value = value;
    return input;
  }

  function elCheckbox(checked = false) {
    const input = document.createElement("input");
    input.className = "gv-checkbox";
    input.type = "checkbox";
    input.checked = checked;
    return input;
  }

  function elNumber(value: number, min: number, max: number, step: number) {
    const input = document.createElement("input");
    input.className = "gv-number";
    input.type = "number";
    input.value = String(value);
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    return input;
  }

  function elSelect<T extends string>(items: Array<[T, string]>) {
    const select = document.createElement("select");
    select.className = "gv-select";
    for (const [value, label] of items) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      select.appendChild(option);
    }
    return select;
  }

  function elTextarea(value: string) {
    const textarea = document.createElement("textarea");
    textarea.className = "gv-textarea";
    textarea.value = value;
    textarea.placeholder = "wrong term => correct term";
    textarea.spellcheck = false;
    return textarea;
  }

  function button(text: string, type: "primary" | "secondary" = "primary") {
    const btn = document.createElement("button");
    btn.className = type === "primary" ? "gv-btn-primary" : "gv-btn-secondary";
    btn.textContent = text;
    return btn;
  }

  function wrap(el: HTMLElement) {
    const div = document.createElement("div");
    div.className = "gv-control-wrap";
    div.append(el);
    return div;
  }

  function clamp(value: number, min: number, max: number) {
    return Math.max(min, Math.min(max, value));
  }

  function toast(msg: string) {
    const el = document.querySelector(".gv-toast") as HTMLElement | null;
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 1800);
  }

  function setSaving(saving: boolean) {
    save.disabled = saving;
    close.disabled = saving;
    save.textContent = saving ? "Saving..." : "Save";
  }
}

function parseGlossary(value: string): GlossaryEntry[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.includes("=>") ? "=>" : ",";
      const [from = "", to = ""] = line.split(separator);
      return {
        from: from.trim(),
        to: to.trim(),
      };
    })
    .filter((entry) => entry.from && entry.to)
    .slice(0, 100);
}

function formatGlossary(glossary: GlossaryEntry[]): string {
  return glossary.map((entry) => `${entry.from} => ${entry.to}`).join("\n");
}

async function loadApiKey(): Promise<string> {
  const current = await window.groqvoice.getApiKey();
  if (current.ok && current.apiKey) return current.apiKey;

  const legacy = consumeLegacyApiKey();
  if (!legacy) return "";

  const migrated = await window.groqvoice.setApiKey(legacy);
  return migrated.ok ? legacy : "";
}
