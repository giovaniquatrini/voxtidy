import "./ui/styles.css";
import { engine, on, say } from "./engine";
import { setUiLanguage, t } from "./i18n";
import { createOverlay } from "./ui/overlay";

const ui = createOverlay();
let timer: number | undefined;

ui.onMic(() => void engine.toggleDictation());
ui.onSettings(() => void engine.openSettings());

on("status", ({ state, detail }) => {
  ui.setState(state, say(detail));
  const recording = state === "recording";
  ui.showLevel(recording);
  window.clearInterval(timer);
  if (recording) {
    const startedAt = performance.now();
    ui.updateTimer(0);
    timer = window.setInterval(
      () => ui.updateTimer(performance.now() - startedAt),
      200
    );
  }
});
on("level", ui.setLevel);
on("toast", (message) => ui.setToast(say(message)));
on("settings-changed", (settings) => {
  setUiLanguage(settings.uiLanguage);
  void refreshLanguage();
});

void refreshLanguage().then((settings) => {
  setUiLanguage(settings.uiLanguage);
  return refreshLanguage();
});

function refreshLanguage() {
  ui.refreshLanguage();
  return engine.overlayReady({
    open: t("open"),
    settings: t("settings"),
    quit: t("quit"),
  });
}
