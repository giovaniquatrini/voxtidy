import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  clipboard,
  Tray,
  Menu,
} from "electron";
import path from "path";
import fs from "fs";
import { spawn } from "child_process";

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let currentHotkey = "Control+Space";

// Variáveis para controle de movimento da janela
let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let windowStartX = 0;
let windowStartY = 0;

function createWindow() {
  win = new BrowserWindow({
    width: 380,
    height: 140,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    show: false,
    skipTaskbar: true,
    focusable: false, // Adicionado para não roubar o foco
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`)
    );
  }

  // Adicionar listeners para eventos de movimento da janela
  setupWindowMovement();
}

function setupWindowMovement() {
  if (!win) return;

  // Listener para quando o mouse é pressionado na barra de título
  ipcMain.on("start-drag", (event, { startX, startY, windowX, windowY }) => {
    isDragging = true;
    dragStartX = startX;
    dragStartY = startY;
    windowStartX = windowX;
    windowStartY = windowY;
  });

  // Listener para quando o mouse é movido
  ipcMain.on("drag-window", (event, { screenX, screenY }) => {
    if (isDragging && win) {
      const newX = windowStartX + (screenX - dragStartX);
      const newY = windowStartY + (screenY - dragStartY);
      win.setPosition(Math.round(newX), Math.round(newY));
    }
  });

  // Listener para quando o mouse é solto
  ipcMain.on("stop-drag", () => {
    isDragging = false;
  });
}

function resolveAsset(...rel: string[]): string {
  const candidates = [
    path.join(process.cwd(), ...rel),
    path.join(app.getAppPath(), ...rel),
    path.join(__dirname, ...rel),
    path.join(process.resourcesPath, ...rel),
  ];
  for (const p of candidates) if (fs.existsSync(p)) return p;
  throw new Error(`Asset não encontrado: ${rel.join("/")}`);
}

function createTray() {
  try {
    const iconPath = resolveAsset("assets", "icon.png");
    tray = new Tray(iconPath);
    tray.setToolTip("GroqVoice");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Abrir", click: () => win?.show() },
        { type: "separator" },
        { label: "Sair", click: () => app.quit() },
      ])
    );
  } catch (e) {
    console.error("[Tray] erro:", e);
    win?.show();
  }
}

function onHotkey() {
  const w = win;
  if (!w) return;
  if (process.platform === "darwin") w.showInactive();
  else w.showInactive(); // Mantém a janela visível mas não ativa para não roubar o foco
  w.webContents.send("toggle-record");
}

function registerHotkey(accelerator: string): boolean {
  globalShortcut.unregisterAll();
  const ok = globalShortcut.register(accelerator, onHotkey);
  if (ok) currentHotkey = accelerator;
  else console.warn(`[Hotkey] Falha ao registrar "${accelerator}"`);
  return ok;
}

function setupIpc() {
  // paste-text: agora recebe { text, paste, delayMs }
  ipcMain.handle(
    "paste-text",
    async (
      _evt,
      payload: unknown
    ): Promise<{ ok: boolean; error?: string }> => {
      try {
        const { text, paste, delayMs } = validatePastePayload(payload);
        clipboard.writeText(text || "");
        win?.hide();

        if (!paste) return { ok: true }; // modo copiar-apenas

        if (process.platform !== "win32") return { ok: true }; // TODO: mac/linux

        const ms = Math.max(0, Math.min(1000, delayMs ?? 180));
        const psCmd =
          `$wshell = New-Object -ComObject wscript.shell; ` +
          `Start-Sleep -Milliseconds ${ms}; ` +
          `$wshell.SendKeys('^v')`;

        await runPowershell(psCmd);
        return { ok: true };
      } catch (e: unknown) {
        console.error("[paste-text] erro:", e);
        // Verifica se é um objeto de erro e extrai a mensagem
        const errorMessage = e instanceof Error ? e.message : String(e);
        return { ok: false, error: errorMessage };
      }
    }
  );

  ipcMain.handle("hide-window", () => {
    win?.hide();
  });

  ipcMain.handle("set-hotkey", (_evt, accelerator: unknown) => {
    const acc = String(accelerator || "").trim() || "Control+Space";
    const ok = registerHotkey(acc);
    return { ok };
  });

  ipcMain.handle("focus-window", () => {
    if (win) {
      // Mostrar a janela (mas não ativa para não roubar o foco)
      if (process.platform === "darwin") win.showInactive();
      else win.showInactive();
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle("enable-focus", () => {
    if (win) {
      win.setFocusable(true);
      // Usar showInactive para não roubar o foco do usuário
      if (process.platform === "darwin") win.showInactive();
      else win.showInactive();
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle("disable-focus", () => {
    if (win) {
      win.setFocusable(false);
      return { ok: true };
    }
    return { ok: false };
  });
}

function validatePastePayload(payload: unknown): {
  text: string;
  paste: boolean;
  delayMs: number;
} {
  // Verifica se o payload é um objeto válido
  if (!payload || typeof payload !== "object") {
    throw new Error("payload inválido");
  }

  // Type assertion para acessar propriedades
  const obj = payload as Record<string, unknown>;

  const text = String(obj.text ?? "");
  const paste = Boolean(obj.paste);
  const delayMs = Number(obj.delayMs ?? 180);
  return { text, paste, delayMs };
}

function runPowershell(cmd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ps = spawn("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      cmd,
    ]);
    ps.on("error", reject);
    ps.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`PS exit ${code}`))
    );
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) {
      // Modificado para manter o foco na janela original
      if (process.platform === "darwin") win.showInactive();
      else win.showInactive();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === "win32")
      app.setAppUserModelId("com.groqvoice.desktop");
    createWindow();
    createTray();
    registerHotkey(currentHotkey); // default; o renderer pode trocar depois
    setupIpc();
    
    // Adicionar evento para gerenciar o foco da janela
    if (win) {
      // Quando a janela ganha foco
      win.on('focus', () => {
        // A janela pode receber eventos de teclado
      });
      
      // Quando a janela perde foco
      win.on('blur', () => {
        // Este evento só deve afetar quando a janela de configurações estiver aberta
        // Enviar mensagem para o renderer para lidar com isso
        if (win) {
          win.webContents.send('window-blur');
        }
      });
    }
  });

  // mantém vivo com tray
  app.on("window-all-closed", () => {
    // Previne o fechamento da aplicação quando todas as janelas são fechadas
  });
  app.on("will-quit", () => globalShortcut.unregisterAll());
}
