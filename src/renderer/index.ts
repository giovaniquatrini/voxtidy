import "./ui/styles.css";
import { audioManager } from "./audio/audioManager";
import { cleanupTranscript } from "./text/textManager";
import { createOverlay } from "./ui/overlay";
import { loadSettings } from "./settings/store";
import { mountSettings } from "./view";

type Result = { ok: true } | { ok: false; error: string };

declare global {
  interface Window {
    groqvoice: {
      onToggleRecord: (cb: () => void) => () => void;
      getApiKey: () => Promise<{ ok: true; apiKey: string } | { ok: false; error: string }>;
      setApiKey: (apiKey: string) => Promise<Result>;
      transcribeAudio: (p: {
        audio: ArrayBuffer;
        mimeType: string;
        language: string | null;
      }) => Promise<({ ok: true; text: string } | { ok: false; error: string })>;
      cleanTranscript: (p: {
        text: string;
        glossary: Array<{ from: string; to: string }>;
      }) => Promise<({ ok: true; text: string } | { ok: false; error: string })>;
      pasteText: (p: {
        text: string;
        paste: boolean;
        delayMs: number;
      }) => Promise<Result>;
    };
    system: {
      onOpenSettings: (cb: () => void) => () => void;
      onCloseSettings: (cb: () => void) => () => void;
      setHotkey: (acc: string) => Promise<Result>;
      getStartAtLogin: () => Promise<
        | { ok: true; enabled: boolean; available: boolean }
        | { ok: false; error: string }
      >;
      setStartAtLogin: (enabled: boolean) => Promise<Result>;
      hideWindow: () => Promise<void>;
      focusWindow: () => Promise<Result>;
      enableFocus: () => Promise<Result>;
      disableFocus: () => Promise<Result>;
    };
  }
}

const ui = createOverlay();
let autoHideTimer: number | null = null;

function clearAutoHide() {
  if (autoHideTimer) window.clearTimeout(autoHideTimer);
  autoHideTimer = null;
}

function scheduleAutoHide(delayMs = 5000) {
  clearAutoHide();
  autoHideTimer = window.setTimeout(() => {
    autoHideTimer = null;
    void window.system.hideWindow();
  }, delayMs);
}

void mountSettings({
  closeSettings: () => ui.closeSettings(),
  onSaved: () => {
    ui.setState("idle", "Settings saved");
    ui.setToast("Settings saved");
    scheduleAutoHide();
  },
});

function openSettings() {
  clearAutoHide();
  ui.openSettings();
}

ui.onSettings(openSettings);
window.system.onOpenSettings(openSettings);
window.system.onCloseSettings(() => ui.closeSettings());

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
  clearAutoHide();
  ui.setState("recording", "Listening...");
  await audioManager.start();
  startTimer();
}

async function stopRecordingAndSend() {
  try {
    ui.setState("sending", "Transcribing...");
    stopTimer();
    const blob = await audioManager.stop();
    const cfg = loadSettings();

    const transcription = await window.groqvoice.transcribeAudio({
      audio: await blob.arrayBuffer(),
      mimeType: blob.type || "audio/webm",
      language: cfg.language,
    });
    if ("error" in transcription) throw new Error(transcription.error);

    let text = cleanupTranscript(transcription.text, {
      autoPunctuation: cfg.autoPunctuation,
      mode: cfg.cleanupMode,
      glossary: cfg.glossary,
    });

    if (cfg.cleanupMode === "smart") {
      ui.setState("cleaning", "Cleaning transcript...");
      const smartCleanup = await window.groqvoice.cleanTranscript({
        text,
        glossary: cfg.glossary,
      });
      if (smartCleanup.ok) {
        text = cleanupTranscript(smartCleanup.text, {
          autoPunctuation: cfg.autoPunctuation,
          mode: "off",
          glossary: cfg.glossary,
        });
      } else {
        ui.setToast("Smart cleanup failed; pasted local cleanup");
      }
    }

    ui.setState("pasting", cfg.autoPaste ? "Pasting..." : "Copying...");
    const pasteResult = await window.groqvoice.pasteText({
      text,
      paste: cfg.autoPaste,
      delayMs: cfg.autoPasteDelayMs,
    });

    ui.setState(
      pasteResult.ok ? "done" : "error",
      "error" in pasteResult ? pasteResult.error : "Done"
    );

    if (!("error" in pasteResult)) setTimeout(() => window.system.hideWindow(), 150);
  } catch (error: unknown) {
    ui.setState("error", error instanceof Error ? error.message : String(error));
  } finally {
    stopTimer();
  }
}

async function hasApiKey(): Promise<boolean> {
  const result = await window.groqvoice.getApiKey();
  return result.ok && Boolean(result.apiKey);
}

async function toggle() {
  if (!audioManager.recording) {
    if (!(await hasApiKey())) {
      ui.openSettings();
      return;
    }
    await startRecording();
  } else {
    await stopRecordingAndSend();
  }
}

ui.onMic(() => {
  void toggle();
});
window.groqvoice.onToggleRecord(() => {
  void toggle();
});

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;

  void (async () => {
    clearAutoHide();
    if (ui.isSettingsOpen()) {
      ui.closeSettings();
      return;
    }

    if (audioManager.recording) {
      stopTimer();
      await audioManager.stop();
      ui.setState("idle", "Canceled");
    }
    await window.system.hideWindow();
  })();
});
