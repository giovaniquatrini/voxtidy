import { t } from "../i18n";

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
  setLevel: (level: number) => void;
  showLevel: (visible: boolean) => void;
  openSettings: () => void;
  closeSettings: () => void;
  isSettingsOpen: () => boolean;
  refreshLanguage: () => void;
};

export function createOverlay(): OverlayUI {
  const root = document.createElement("div");
  root.className = "gv-root";

  const mic = document.createElement("button");
  mic.className = "gv-btn gv-mic";
  mic.title = t("startStop");
  mic.appendChild(svgIcon("mic"));
  mic.setAttribute("aria-label", t("startStop"));

  const status = document.createElement("div");
  status.className = "gv-status";
  const title = document.createElement("div");
  title.className = "gv-title";
  title.textContent = t("appName");
  const sub = document.createElement("div");
  sub.className = "gv-sub";
  sub.textContent = t("ready");
  const timer = document.createElement("div");
  timer.className = "gv-chip";
  timer.textContent = "00:00";
  status.append(title, sub, timer);

  const gear = document.createElement("button");
  gear.className = "gv-gear";
  gear.title = t("settings");
  gear.appendChild(svgIcon("settings"));
  gear.setAttribute("aria-label", t("settings"));

  root.append(mic, status, gear);

  const toast = document.createElement("div");
  toast.className = "gv-toast";
  root.appendChild(toast);

  const levelBar = document.createElement("div");
  levelBar.className = "gv-level-bar";
  levelBar.setAttribute("aria-hidden", "true");
  const levelBarMask = document.createElement("div");
  levelBarMask.className = "gv-level-bar-mask";
  levelBar.appendChild(levelBarMask);
  root.appendChild(levelBar);

  const modal = document.createElement("div");
  modal.className = "gv-modal";
  modal.id = "gv-settings-modal";
  root.appendChild(modal);

  document.body.replaceChildren(root);

  let currentState: OverlayState = "idle";

  function setState(next: OverlayState, subtitle?: string) {
    currentState = next;
    title.textContent = stateTitle(next);
    if (subtitle) sub.textContent = subtitle;
    mic.classList.toggle("recording", next === "recording");
  }

  function refreshLanguage() {
    mic.title = t("startStop");
    mic.setAttribute("aria-label", t("startStop"));
    gear.title = t("settings");
    gear.setAttribute("aria-label", t("settings"));
    title.textContent = stateTitle(currentState);
    if (currentState === "idle") sub.textContent = t("ready");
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

  function setLevel(level: number) {
    const clamped = Math.max(0, Math.min(1, level));
    levelBarMask.style.width = `${Math.round((1 - clamped) * 100)}%`;
  }

  function showLevel(visible: boolean) {
    levelBar.classList.toggle("active", visible);
    if (!visible) setLevel(0);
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
    setLevel,
    showLevel,
    openSettings,
    closeSettings,
    isSettingsOpen,
    refreshLanguage,
  };
}

function stateTitle(state: OverlayState): string {
  const keys: Record<OverlayState, Parameters<typeof t>[0]> = {
    idle: "appName",
    recording: "recording",
    sending: "transcribing",
    cleaning: "cleaning",
    pasting: "pasting",
    done: "done",
    error: "error",
  };
  return t(keys[state]);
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
