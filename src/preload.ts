import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("groqvoice", {
  onToggleRecord: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("toggle-record", listener);
    return () => ipcRenderer.removeListener("toggle-record", listener);
  },
  getApiKey: () => ipcRenderer.invoke("get-api-key"),
  setApiKey: (apiKey: string) => ipcRenderer.invoke("set-api-key", apiKey),
  transcribeAudio: (payload: {
    audio: ArrayBuffer;
    mimeType: string;
    language: string | null;
  }) => ipcRenderer.invoke("transcribe-audio", payload),
  cleanTranscript: (payload: {
    text: string;
    glossary: Array<{ from: string; to: string }>;
  }) => ipcRenderer.invoke("clean-transcript", payload),
  pasteText: (payload: { text: string; paste: boolean; delayMs: number }) =>
    ipcRenderer.invoke("paste-text", payload),
});

contextBridge.exposeInMainWorld("system", {
  getAppIcon: () => ipcRenderer.invoke("get-app-icon"),
  getSystemLocale: () => ipcRenderer.invoke("get-system-locale"),
  setUiLocale: (locale: string) => ipcRenderer.invoke("set-ui-locale", locale),
  setOverlayBusy: (busy: boolean) =>
    ipcRenderer.invoke("set-overlay-busy", busy),
  onOpenSettings: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("open-settings", listener);
    return () => ipcRenderer.removeListener("open-settings", listener);
  },
  onCloseSettings: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("close-settings", listener);
    return () => ipcRenderer.removeListener("close-settings", listener);
  },
  setHotkey: (accelerator: string) =>
    ipcRenderer.invoke("set-hotkey", accelerator),
  getStartAtLogin: () => ipcRenderer.invoke("get-start-at-login"),
  setStartAtLogin: (enabled: boolean) =>
    ipcRenderer.invoke("set-start-at-login", enabled),
  hideWindow: () => ipcRenderer.invoke("hide-window"),
  focusWindow: () => ipcRenderer.invoke("focus-window"),
  enableFocus: () => ipcRenderer.invoke("enable-focus"),
  disableFocus: () => ipcRenderer.invoke("disable-focus"),
});
