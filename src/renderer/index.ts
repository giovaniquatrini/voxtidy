import "./ui/styles.css";
import type { SupportedLocale } from "../shared/i18n";
import { audioManager } from "./audio/audioManager";
import { createStreamAnalyser, type StreamAnalyser } from "./audio/levelMeter";
import {
  configureI18n,
  getCurrentLocale,
  setUiLanguage,
  t,
} from "./i18n";
import { loadSettings, type Settings } from "./settings/store";
import { cleanupTranscript } from "./text/textManager";
import { createOverlay, type OverlayUI } from "./ui/overlay";
import { mountSettings } from "./view";

type Result = { ok: true } | { ok: false; error: string };

declare global {
  interface Window {
    groqvoice: {
      onToggleRecord: (cb: () => void) => () => void;
      getApiKey: () => Promise<
        { ok: true; apiKey: string } | { ok: false; error: string }
      >;
      setApiKey: (apiKey: string) => Promise<Result>;
      transcribeAudio: (payload: {
        audio: ArrayBuffer;
        mimeType: string;
        language: string | null;
      }) => Promise<
        { ok: true; text: string } | { ok: false; error: string }
      >;
      cleanTranscript: (payload: {
        text: string;
        glossary: Array<{ from: string; to: string }>;
      }) => Promise<
        { ok: true; text: string } | { ok: false; error: string }
      >;
      pasteText: (payload: {
        text: string;
        paste: boolean;
        delayMs: number;
      }) => Promise<Result>;
    };
    system: {
      getAppIcon: () => Promise<
        { ok: true; dataUrl: string } | { ok: false; error: string }
      >;
      getSystemLocale: () => Promise<
        { ok: true; locale: SupportedLocale } | { ok: false; error: string }
      >;
      setUiLocale: (locale: SupportedLocale) => Promise<Result>;
      setOverlayBusy: (busy: boolean) => Promise<Result>;
      onOpenSettings: (cb: () => void) => () => void;
      onCloseSettings: (cb: () => void) => () => void;
      setHotkey: (accelerator: string) => Promise<Result>;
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

void bootstrap();

async function bootstrap(): Promise<void> {
  const settings = loadSettings();
  const localeResult = await window.system.getSystemLocale();
  configureI18n(
    localeResult.ok ? localeResult.locale : "en",
    settings.uiLanguage
  );
  await window.system.setUiLocale(getCurrentLocale());

  const ui = createOverlay();
  let autoHideTimer: number | null = null;
  let startedAt = 0;
  let recordingTimer: number | null = null;
  let levelAnalyser: StreamAnalyser | null = null;

  function stopLevelAnalyser() {
    levelAnalyser?.stop();
    levelAnalyser = null;
    ui.showLevel(false);
  }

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

  function startTimer() {
    startedAt = performance.now();
    stopTimer();
    ui.updateTimer(0);
    recordingTimer = window.setInterval(
      () => ui.updateTimer(performance.now() - startedAt),
      200
    );
  }

  function stopTimer() {
    if (recordingTimer) window.clearInterval(recordingTimer);
    recordingTimer = null;
  }

  async function openSettings() {
    clearAutoHide();
    await mountSettings({
      closeSettings: () => ui.closeSettings(),
      onSaved: async (next) => applySavedSettings(ui, next, scheduleAutoHide),
    });
    ui.openSettings();
  }

  async function startRecording() {
    clearAutoHide();
    await window.system.setOverlayBusy(true);
    ui.setState("recording", t("listening"));
    try {
      await audioManager.start({ deviceId: loadSettings().micDeviceId });
      startTimer();
    } catch (error) {
      await window.system.setOverlayBusy(false);
      throw error;
    }

    // The level meter is a non-fatal nicety; never let it abort recording.
    const stream = audioManager.mediaStream;
    if (stream) {
      try {
        levelAnalyser = createStreamAnalyser(stream, (level) =>
          ui.setLevel(level)
        );
        ui.showLevel(true);
      } catch (error) {
        console.error("[level-meter] error:", error);
        stopLevelAnalyser();
      }
    }
  }

  async function stopRecordingAndSend() {
    stopLevelAnalyser();
    try {
      ui.setState("sending", t("transcribingDetail"));
      stopTimer();
      const blob = await audioManager.stop();
      const current = loadSettings();

      const transcription = await window.groqvoice.transcribeAudio({
        audio: await blob.arrayBuffer(),
        mimeType: blob.type || "audio/webm",
        language: current.language,
      });
      if ("error" in transcription) throw new Error(transcription.error);

      let text = cleanupTranscript(transcription.text, {
        autoPunctuation: current.autoPunctuation,
        mode: current.cleanupMode,
        glossary: current.glossary,
      });

      if (current.cleanupMode === "smart") {
        ui.setState("cleaning", t("cleaningDetail"));
        const smartCleanup = await window.groqvoice.cleanTranscript({
          text,
          glossary: current.glossary,
        });
        if (smartCleanup.ok) {
          text = cleanupTranscript(smartCleanup.text, {
            autoPunctuation: current.autoPunctuation,
            mode: "off",
            glossary: current.glossary,
          });
        } else {
          ui.setToast(t("smartCleanupFallback"));
        }
      }

      ui.setState(
        "pasting",
        current.autoPaste ? t("pastingDetail") : t("copyingDetail")
      );
      const pasteResult = await window.groqvoice.pasteText({
        text,
        paste: current.autoPaste,
        delayMs: current.autoPasteDelayMs,
      });

      ui.setState(
        pasteResult.ok ? "done" : "error",
        "error" in pasteResult ? pasteResult.error : t("done")
      );

      if (pasteResult.ok) {
        setTimeout(() => window.system.hideWindow(), 150);
      }
    } catch (error: unknown) {
      ui.setState(
        "error",
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      stopTimer();
      await window.system.setOverlayBusy(false);
    }
  }

  async function hasApiKey(): Promise<boolean> {
    const result = await window.groqvoice.getApiKey();
    return result.ok && Boolean(result.apiKey);
  }

  async function toggle() {
    if (!audioManager.recording) {
      if (!(await hasApiKey())) {
        await openSettings();
        return;
      }
      await startRecording();
    } else {
      await stopRecordingAndSend();
    }
  }

  ui.onSettings(() => void openSettings());
  ui.onMic(() => void toggle());
  window.groqvoice.onToggleRecord(() => void toggle());
  window.system.onOpenSettings(() => void openSettings());
  window.system.onCloseSettings(() => ui.closeSettings());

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
        stopLevelAnalyser();
        await audioManager.stop();
        await window.system.setOverlayBusy(false);
        ui.setState("idle", t("canceled"));
      }
      await window.system.hideWindow();
    })();
  });
}

async function applySavedSettings(
  ui: OverlayUI,
  settings: Settings,
  scheduleAutoHide: () => void
): Promise<void> {
  setUiLanguage(settings.uiLanguage);
  await window.system.setUiLocale(getCurrentLocale());
  ui.refreshLanguage();
  ui.setState("idle", t("settingsSaved"));
  ui.setToast(t("settingsSaved"));
  scheduleAutoHide();
}
