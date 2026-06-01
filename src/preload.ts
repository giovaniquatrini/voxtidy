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
  pasteText: (payload: { text: string; paste: boolean; delayMs: number }) =>
    ipcRenderer.invoke("paste-text", payload),
});

contextBridge.exposeInMainWorld("system", {
  setHotkey: (accelerator: string) =>
    ipcRenderer.invoke("set-hotkey", accelerator),
  hideWindow: () => ipcRenderer.invoke("hide-window"),
  focusWindow: () => ipcRenderer.invoke("focus-window"),
  enableFocus: () => ipcRenderer.invoke("enable-focus"),
  disableFocus: () => ipcRenderer.invoke("disable-focus"),
});
