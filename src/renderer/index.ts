import "./ui/styles.css";
import { audioManager } from "./audio/audioManager";
import { postProcess } from "./text/textManager";
import { createOverlay } from "./ui/overlay";
import { loadSettings } from "./settings/store";
import { sendToGroq } from "./groqApi";
import { mountSettings } from "./view";

declare global {
  interface Window {
    groqvoice: {
      onToggleRecord: (cb: () => void) => () => void;
      pasteText: (p: {
        text: string;
        paste: boolean;
        delayMs: number;
      }) => Promise<{ ok: boolean; error?: string }>;
    };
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

const ui = createOverlay();
mountSettings();

ui.onSettings(() => ui.openSettings());

let t0 = 0;
let timerId: number | null = null;

function startTimer() {
  t0 = performance.now();
  stopTimer();
  timerId = window.setInterval(
    () => ui.updateTimer(performance.now() - t0),
    200
  );
}
function stopTimer() {
  if (timerId) window.clearInterval(timerId);
  timerId = null;
}

async function startRecording() {
  ui.setState("recording", "Falando…");
  await audioManager.start();
  startTimer();
}

async function stopRecordingAndSend() {
  try {
    ui.setState("sending", "Transcrevendo…");
    stopTimer();
    const blob = await audioManager.stop();
    const textRaw = await sendToGroq(blob);

    const cfg = loadSettings();
    const text = postProcess(textRaw, { autoPunctuation: cfg.autoPunctuation });

    const res = await window.groqvoice.pasteText({
      text,
      paste: cfg.autoPaste,
      delayMs: cfg.autoPasteDelayMs,
    });

    ui.setState(
      res.ok ? "done" : "error",
      res.ok ? "Concluído" : res.error || "Falha"
    );

    setTimeout(() => window.system.hideWindow(), 150);
  } catch (e: unknown) {
    ui.setState("error", String((e && (e as Error).message) || e));
  } finally {
    stopTimer();
  }
}

async function toggle() {
  const cfg = loadSettings();
  if (!audioManager.recording) {
    if (!cfg.apiKey) {
      ui.openSettings();
      return;
    }
    await startRecording();
  } else {
    await stopRecordingAndSend();
  }
}

ui.onMic(toggle);
// Registrar o callback para o atalho Ctrl+Space
window.groqvoice.onToggleRecord(toggle);

window.addEventListener("keydown", async (e) => {
  if (e.key === "Escape") {
    if (audioManager.recording) {
      stopTimer();
      await audioManager.stop();
      ui.setState("idle", "Cancelado");
    }
    await window.system.hideWindow();
  }
});
