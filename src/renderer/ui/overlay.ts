export type OverlayState = "idle" | "recording" | "sending" | "done" | "error";

export type OverlayUI = {
  root: HTMLElement;
  setState: (s: OverlayState, sub?: string) => void;
  updateTimer: (ms: number) => void;
  onMic: (cb: () => void) => void;
  onSettings: (cb: () => void) => void;
  setToast: (msg: string) => void;
  openSettings: () => void;
  closeSettings: () => void;
  isSettingsOpen: () => boolean;
};

export function createOverlay(): OverlayUI {
  const root = document.createElement("div");
  root.className = "gv-root";

  const mic = document.createElement("button");
  mic.className = "gv-btn gv-mic";
  mic.title = "Iniciar/Parar (Ctrl+Space)";
  mic.textContent = "🎙";
  mic.setAttribute("aria-label", "Iniciar ou parar gravacao");

  const status = document.createElement("div");
  status.className = "gv-status";
  const title = document.createElement("div");
  title.className = "gv-title";
  title.textContent = "Pronto";
  const sub = document.createElement("div");
  sub.className = "gv-sub";
  sub.textContent = "Pressione Ctrl+Space para gravar";
  const timer = document.createElement("div");
  timer.className = "gv-chip";
  timer.textContent = "00:00";
  status.append(title, sub, timer);

  const gear = document.createElement("button");
  gear.className = "gv-gear";
  gear.title = "Configuracoes";
  gear.textContent = "⚙";
  gear.setAttribute("aria-label", "Abrir configuracoes");

  root.append(mic, status, gear);

  const toast = document.createElement("div");
  toast.className = "gv-toast";
  root.appendChild(toast);

  const modal = document.createElement("div");
  modal.className = "gv-modal";
  modal.id = "gv-settings-modal";
  root.appendChild(modal);

  document.body.replaceChildren(root);

  function setState(next: OverlayState, subtitle?: string) {
    const map: Record<OverlayState, string> = {
      idle: "Pronto",
      recording: "Gravando...",
      sending: "Transcrevendo...",
      done: "Concluido",
      error: "Erro",
    };
    title.textContent = map[next];
    if (subtitle) sub.textContent = subtitle;
    mic.classList.toggle("recording", next === "recording");
  }

  function updateTimer(ms: number) {
    const sec = Math.floor(ms / 1000);
    const mm = String(Math.floor(sec / 60)).padStart(2, "0");
    const ss = String(sec % 60).padStart(2, "0");
    timer.textContent = `${mm}:${ss}`;
  }

  function onMic(cb: () => void) {
    mic.addEventListener("click", cb);
  }

  function onSettings(cb: () => void) {
    gear.addEventListener("click", cb);
  }

  let toastTimer: number | null = null;
  function setToast(msg: string) {
    toast.textContent = msg;
    toast.classList.add("show");
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("show"), 1800);
  }

  function openSettings() {
    modal.classList.add("open");
    void window.system.enableFocus();
  }

  function closeSettings() {
    if (!isSettingsOpen()) return;
    modal.classList.remove("open");
    void window.system.disableFocus();
  }

  function isSettingsOpen() {
    return modal.classList.contains("open");
  }

  return {
    root,
    setState,
    updateTimer,
    onMic,
    onSettings,
    setToast,
    openSettings,
    closeSettings,
    isSettingsOpen,
  };
}
