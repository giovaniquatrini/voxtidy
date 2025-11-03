export type OverlayState = "idle" | "recording" | "sending" | "done" | "error";

// Adicionar declaração global para window.system
declare global {
  interface Window {
    system: {
      setHotkey: (acc: string) => Promise<{ ok: boolean }>;
      hideWindow: () => Promise<void>;
      focusWindow: () => Promise<{ ok: boolean }>;
      enableFocus: () => Promise<{ ok: boolean }>;
      disableFocus: () => Promise<{ ok: boolean }>;
      // Funções para mover a janela
      startDrag: (payload: {
        startX: number;
        startY: number;
        windowX: number;
        windowY: number;
      }) => void;
      dragWindow: (payload: { screenX: number; screenY: number }) => void;
      stopDrag: () => void;
    };
    settingsModalOpen: boolean;
  }
}

export type OverlayUI = {
  root: HTMLElement;
  setState: (s: OverlayState, sub?: string) => void;
  updateTimer: (ms: number) => void;
  onMic: (cb: () => void) => void;
  onSettings: (cb: () => void) => void;
  setToast: (msg: string) => void;
  openSettings: () => void;
  closeSettings: () => void;
};

export function createOverlay(): OverlayUI {
  const root = document.createElement("div");
  root.className = "gv-root";

  // mic button
  const mic = document.createElement("button");
  mic.className = "gv-btn gv-mic";
  mic.title = "Iniciar/Parar (Ctrl+Space)";
  mic.innerHTML = "🎙️";

  // status block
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

  // gear
  const gear = document.createElement("div");
  gear.className = "gv-gear";
  gear.title = "Configurações";
  gear.innerHTML = "⚙️";

  root.append(mic, status, gear);

  // toast
  const toast = document.createElement("div");
  toast.className = "gv-toast";
  root.appendChild(toast);

  // settings modal (conteúdo real montado por view.ts)
  const modal = document.createElement("div");
  modal.className = "gv-modal";
  modal.id = "gv-settings-modal";
  root.appendChild(modal);

  // compose
  document.body.innerHTML = "";
  document.body.appendChild(root);

  // Adicionar funcionalidade de arrastar a janela
  let isDragging = false;

  // Função para iniciar o arrasto
  function startDrag(e: MouseEvent) {
    // Verificar se o clique foi em um elemento interativo
    const target = e.target as HTMLElement;
    const interactiveElements = ["input", "button", "select", "textarea"];

    // Se o clique foi em um elemento interativo, não iniciar o arrasto
    if (
      interactiveElements.includes(target.tagName.toLowerCase()) ||
      target.closest("input, button, select, textarea")
    ) {
      return;
    }

    // Se o clique foi no botão de configurações, não iniciar o arrasto
    if (target === gear || target.closest(".gv-gear")) {
      return;
    }

    // Se o clique foi no botão do microfone, não iniciar o arrasto
    if (target === mic || target.closest(".gv-btn")) {
      return;
    }

    // Se o clique foi na modal de configurações (inclusive campos de entrada dentro dela), não iniciar o arrasto
    if (target === modal || target.closest(".gv-modal")) {
      return;
    }

    isDragging = true;
    const startX = e.screenX;
    const startY = e.screenY;

    // Obter posição atual da janela
    const windowX = window.screenX;
    const windowY = window.screenY;

    // Enviar mensagem para o processo principal
    window.system.startDrag({ startX, startY, windowX, windowY });

    e.preventDefault();
  }

  // Função para mover a janela
  function dragWindow(e: MouseEvent) {
    if (!isDragging) return;

    // Enviar posição atual do mouse
    window.system.dragWindow({ screenX: e.screenX, screenY: e.screenY });
  }

  // Função para parar o arrasto
  function stopDrag() {
    if (!isDragging) return;

    isDragging = false;
    window.system.stopDrag();
  }

  // Adicionar listeners de eventos do mouse ao elemento raiz
  root.addEventListener("mousedown", startDrag);

  document.addEventListener("mousemove", dragWindow);
  document.addEventListener("mouseup", stopDrag);

  // API
  function setState(next: OverlayState, subtitle?: string) {
    const map: Record<OverlayState, string> = {
      idle: "Pronto",
      recording: "Gravando…",
      sending: "Transcrevendo…",
      done: "Concluído",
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
    // Sinalizar que a janela de configurações está aberta
    if (window.settingsModalOpen !== undefined) {
      window.settingsModalOpen = true;
    }
    // Enviar mensagem para o processo principal solicitar foco quando a modal de configurações estiver aberta
    if (window.system && window.system.enableFocus) {
      window.system.enableFocus();
    }
  }
  function closeSettings() {
    modal.classList.remove("open");
    // Sinalizar que a janela de configurações está fechada
    if (window.settingsModalOpen !== undefined) {
      window.settingsModalOpen = false;
    }
    // Enviar mensagem para o processo principal voltar ao comportamento padrão
    if (window.system && window.system.disableFocus) {
      window.system.disableFocus();
    }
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
  };
}
