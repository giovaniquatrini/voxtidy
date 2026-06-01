import {
  consumeLegacyApiKey,
  loadSettings,
  updateSettings,
} from "./settings/store";

type SettingsHandlers = {
  closeSettings: () => void;
  onSaved: () => void;
};

export async function mountSettings({ closeSettings, onSaved }: SettingsHandlers) {
  const modal = document.getElementById("gv-settings-modal");
  if (!modal) {
    console.error("Elemento gv-settings-modal nao encontrado");
    return;
  }
  modal.innerHTML = "";

  const cfg = loadSettings();
  const savedApiKey = await loadApiKey();

  const title = document.createElement("div");
  title.className = "gv-modal-title";
  title.textContent = "Configuracoes";
  modal.appendChild(title);

  const row = (label: string, input: HTMLElement) => {
    const r = document.createElement("div");
    r.className = "gv-row";
    const l = document.createElement("div");
    l.textContent = label;
    r.append(l, input);
    return r;
  };

  const apiKey = elInput("password", savedApiKey);
  const hotkey = elInput("text", cfg.hotkey);
  const language = elInput(
    "text",
    cfg.language ?? "",
    "pt / en / vazio (auto)"
  );
  const autoPaste = elCheckbox(cfg.autoPaste);
  const delay = elNumber(cfg.autoPasteDelayMs, 50, 500, 10);
  const autoPunct = elCheckbox(cfg.autoPunctuation);

  const actions = document.createElement("div");
  actions.className = "gv-actions";
  const save = button("Salvar", "primary");
  const close = button("Fechar", "secondary");
  actions.append(save, close);

  modal.append(
    row("API Key", apiKey),
    row("Atalho", hotkey),
    row("Idioma", language),
    row("Colar automatico", wrap(autoPaste)),
    row("Delay colagem (ms)", delay),
    row("Pontuacao automatica", wrap(autoPunct)),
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
      });

      const hotkeyResult = await window.system.setHotkey(next.hotkey);
      if ("error" in hotkeyResult) {
        toast(hotkeyResult.error);
        return;
      }

      closeSettings();
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  close.onclick = closeSettings;

  function elInput(type: string, value = "", placeholder = "") {
    const i = document.createElement("input");
    i.className = "gv-input";
    i.type = type;
    i.value = value;
    if (placeholder) i.placeholder = placeholder;
    return i;
  }

  function elCheckbox(checked = false) {
    const c = document.createElement("input");
    c.type = "checkbox";
    c.checked = checked;
    return c;
  }

  function elNumber(value: number, min: number, max: number, step: number) {
    const n = document.createElement("input");
    n.className = "gv-number";
    n.type = "number";
    n.value = String(value);
    n.min = String(min);
    n.max = String(max);
    n.step = String(step);
    return n;
  }

  function button(text: string, type: "primary" | "secondary" = "primary") {
    const b = document.createElement("button");
    b.className = type === "primary" ? "gv-btn-primary" : "gv-btn-secondary";
    b.textContent = text;
    return b;
  }

  function wrap(el: HTMLElement) {
    const d = document.createElement("div");
    d.append(el);
    return d;
  }

  function clamp(n: number, a: number, b: number) {
    return Math.max(a, Math.min(b, n));
  }

  function toast(msg: string) {
    const t = document.querySelector(".gv-toast") as HTMLElement | null;
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(() => t.classList.remove("show"), 1800);
  }

  function setSaving(saving: boolean) {
    save.disabled = saving;
    close.disabled = saving;
    save.textContent = saving ? "Salvando..." : "Salvar";
  }
}

async function loadApiKey(): Promise<string> {
  const current = await window.groqvoice.getApiKey();
  if (current.ok && current.apiKey) return current.apiKey;

  const legacy = consumeLegacyApiKey();
  if (!legacy) return "";

  const migrated = await window.groqvoice.setApiKey(legacy);
  return migrated.ok ? legacy : "";
}
