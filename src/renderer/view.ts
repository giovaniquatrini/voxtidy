import { loadSettings, updateSettings } from "./settings/store";

declare global {
  interface Window {
    system: {
      setHotkey: (acc: string) => Promise<{ ok: boolean }>;
      hideWindow: () => Promise<void>;
      startDrag: (payload: {
        startX: number;
        startY: number;
        windowX: number;
        windowY: number;
      }) => void;
      dragWindow: (payload: { screenX: number; screenY: number }) => void;
      stopDrag: () => void;
    };
  }
}

export function mountSettings() {
  const modal = document.getElementById("gv-settings-modal");
  if (!modal) {
    console.error("Elemento gv-settings-modal não encontrado");
    return;
  }
  modal.innerHTML = "";

  const cfg = loadSettings();

  // Adicionando título à janela de configurações
  const title = document.createElement("div");
  title.className = "gv-modal-title";
  title.textContent = "Configurações";
  modal.appendChild(title);

  const row = (label: string, input: HTMLElement) => {
    const r = document.createElement("div");
    r.className = "gv-row";
    const l = document.createElement("div");
    l.textContent = label;
    r.append(l, input);
    return r;
  };

  const apiKey = elInput("password", cfg.apiKey);
  const hotkey = elInput("text", cfg.hotkey);
  // Removido: const model = elInput("text", cfg.model);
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
    // Removido: row("Modelo", model),
    row("Idioma", language),
    row("Colar automático", wrap(autoPaste)),
    row("Delay colagem (ms)", delay),
    row("Pontuação automática", wrap(autoPunct)),
    actions
  );

  // Adicionar evento para permitir o foco nos inputs da modal
  apiKey.addEventListener('focus', (e) => {
    e.stopPropagation();
  });
  hotkey.addEventListener('focus', (e) => {
    e.stopPropagation();
  });
  language.addEventListener('focus', (e) => {
    e.stopPropagation();
  });
  delay.addEventListener('focus', (e) => {
    e.stopPropagation();
  });

  save.onclick = async () => {
    const next = updateSettings({
      apiKey: apiKey.value.trim(),
      hotkey: hotkey.value.trim() || "Control+Space",
      // Removido: model: model.value.trim() || "whisper-large-v3",
      language: language.value.trim() ? language.value.trim() : null,
      autoPaste: autoPaste.checked,
      autoPasteDelayMs: clamp(Number(delay.value) || 180, 50, 500),
      autoPunctuation: autoPunct.checked,
    });

    const { ok } = await window.system.setHotkey(next.hotkey);
    toast(ok ? "Atalho atualizado" : "Falha ao registrar atalho");
  };

  close.onclick = () => modal.classList.remove("open");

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
}
