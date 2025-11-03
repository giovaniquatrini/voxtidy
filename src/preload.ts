import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("groqvoice", {
  onToggleRecord: (cb: () => void) => {
    const listener = () => cb();
    ipcRenderer.on("toggle-record", listener);
    return () => ipcRenderer.removeListener("toggle-record", listener);
  },
  // agora aceita objeto { text, paste, delayMs }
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
  // Funções para mover a janela
  startDrag: (payload: {
    startX: number;
    startY: number;
    windowX: number;
    windowY: number;
  }) => ipcRenderer.send("start-drag", payload),
  dragWindow: (payload: { screenX: number; screenY: number }) =>
    ipcRenderer.send("drag-window", payload),
  stopDrag: () => ipcRenderer.send("stop-drag"),
});


