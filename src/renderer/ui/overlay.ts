export type OverlayState =
  | "idle"
  | "recording"
  | "sending"
  | "cleaning"
  | "pasting"
  | "done"
  | "error";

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
  mic.title = "Start/Stop (Ctrl+Space)";
  mic.appendChild(svgIcon("mic"));
  mic.setAttribute("aria-label", "Start or stop recording");

  const status = document.createElement("div");
  status.className = "gv-status";
  const title = document.createElement("div");
  title.className = "gv-title";
  title.textContent = "VoxTidy";
  const sub = document.createElement("div");
  sub.className = "gv-sub";
  sub.textContent = "Ready to dictate";
  const timer = document.createElement("div");
  timer.className = "gv-chip";
  timer.textContent = "00:00";
  status.append(title, sub, timer);

  const gear = document.createElement("button");
  gear.className = "gv-gear";
  gear.title = "Settings";
  gear.appendChild(svgIcon("settings"));
  gear.setAttribute("aria-label", "Open settings");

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
      idle: "VoxTidy",
      recording: "Recording",
      sending: "Transcribing",
      cleaning: "Cleaning",
      pasting: "Pasting",
      done: "Done",
      error: "Error",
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

function svgIcon(name: "mic" | "settings"): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "gv-icon");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");

  const paths =
    name === "mic"
      ? [
          ["path", "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"],
          ["path", "M19 10v2a7 7 0 0 1-14 0v-2"],
          ["path", "M12 19v3"],
          ["path", "M8 22h8"],
        ]
      : [
          ["path", "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.51a2 2 0 0 1 1-1.72l.15-.1a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z"],
          ["circle", "12", "12", "3"],
        ];

  for (const item of paths) {
    if (item[0] === "path") {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", item[1]);
      svg.appendChild(path);
    } else {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", item[1]);
      circle.setAttribute("cy", item[2]);
      circle.setAttribute("r", item[3]);
      svg.appendChild(circle);
    }
  }

  return svg;
}
