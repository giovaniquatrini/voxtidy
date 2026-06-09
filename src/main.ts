import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  safeStorage,
  screen,
  Tray,
} from "electron";
import squirrelStartup from "electron-squirrel-startup";
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import {
  detectSupportedLocale,
  translate,
  type SupportedLocale,
} from "./shared/i18n";

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

type IpcResult<T = undefined> = T extends undefined
  ? { ok: true } | { ok: false; error: string }
  : ({ ok: true } & T) | { ok: false; error: string };

type TranscribePayload = {
  audio: ArrayBuffer | ArrayBufferView;
  mimeType?: string;
  language?: string | null;
};

type GlossaryEntry = {
  from: string;
  to: string;
};

type CleanTranscriptPayload = {
  text: string;
  glossary: GlossaryEntry[];
};

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let currentHotkey = "Control+Space";
let currentUiLocale: SupportedLocale = "en";
let settingsVisible = false;
let overlayBusy = false;
let compactAutoHideTimer: ReturnType<typeof setTimeout> | null = null;
let ignoreSettingsBlurUntil = 0;
const OPEN_SETTINGS_ARG = "--settings";
const COMPACT_SIZE = { width: 320, height: 104 };
const SETTINGS_SIZE = { width: 700, height: 620 };
const WINDOW_MARGIN = 16;
const COMPACT_AUTO_HIDE_MS = 5000;
const TRAY_SETTINGS_DELAY_MS = 250;
const SETTINGS_OPEN_EVENT_DELAY_MS = 150;
const SETTINGS_BLUR_GRACE_MS = 1000;
const GROQ_TRANSCRIPTION_MODEL = "whisper-large-v3-turbo";
const GROQ_CLEANUP_MODEL = "llama-3.3-70b-versatile";

function createWindow() {
  const iconPath = resolveAsset("assets", "icon.ico");
  win = new BrowserWindow({
    width: COMPACT_SIZE.width,
    height: COMPACT_SIZE.height,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    show: false,
    skipTaskbar: true,
    focusable: false,
    transparent: true,
    backgroundColor: "#00000000",
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    win.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`)
    );
  }

  if (process.argv.includes(OPEN_SETTINGS_ARG)) {
    win.webContents.once("did-finish-load", openSettingsWindow);
  }

  placeWindowAtBottomRight(COMPACT_SIZE);

  win.on("blur", () => {
    if (Date.now() < ignoreSettingsBlurUntil) return;
    if (settingsVisible) win?.webContents.send("close-settings");
  });

  win.webContents.on("before-input-event", (event, input) => {
    if (input.key !== "Escape" || input.type !== "keyDown") return;
    event.preventDefault();
    if (settingsVisible) {
      win?.webContents.send("close-settings");
      return;
    }
    hideWindow();
  });
}

function resolveAsset(...rel: string[]): string {
  const resourceRelative =
    rel[0] === "assets" ? rel.slice(1) : rel;
  const candidates = [
    path.join(process.cwd(), ...rel),
    path.join(app.getAppPath(), ...rel),
    path.join(__dirname, ...rel),
    path.join(process.resourcesPath, ...rel),
    path.join(process.resourcesPath, ...resourceRelative),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Asset not found: ${rel.join("/")}`);
}

function createTray() {
  try {
    const iconPath = resolveAsset("assets", "icon.ico");
    tray = new Tray(iconPath);
    tray.setToolTip("VoxTidy");
    updateTrayMenu();
  } catch (error) {
    console.error("[Tray] error:", error);
    win?.show();
  }
}

function updateTrayMenu(): void {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: translate(currentUiLocale, "open"),
        click: () => showCompactWindow({ autoHide: true }),
      },
      {
        label: translate(currentUiLocale, "settings"),
        click: () => setTimeout(openSettingsWindow, TRAY_SETTINGS_DELAY_MS),
      },
      { type: "separator" },
      {
        label: translate(currentUiLocale, "quit"),
        click: () => app.quit(),
      },
    ])
  );
}

function onHotkey() {
  const windowRef = win;
  if (!windowRef) return;
  revealCompactWindow();
  setTimeout(() => {
    if (!windowRef.isDestroyed()) {
      windowRef.webContents.send("toggle-record");
    }
  }, 40);
}

function registerHotkey(accelerator: string): IpcResult {
  const acc = normalizeHotkey(accelerator);
  if (!acc) {
    return {
      ok: false,
      error: translate(currentUiLocale, "invalidShortcut"),
    };
  }

  globalShortcut.unregisterAll();
  const ok = globalShortcut.register(acc, onHotkey);
  if (!ok) {
    return {
      ok: false,
      error: translate(currentUiLocale, "shortcutRegistrationFailed", {
        shortcut: acc,
      }),
    };
  }

  currentHotkey = acc;
  return { ok: true };
}

function setupIpc() {
  ipcMain.handle("get-app-icon", (): IpcResult<{ dataUrl: string }> => {
    try {
      const iconPath = resolveAsset("assets", "icon.png");
      const icon = fs.readFileSync(iconPath).toString("base64");
      return { ok: true, dataUrl: `data:image/png;base64,${icon}` };
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle(
    "get-system-locale",
    (): IpcResult<{ locale: SupportedLocale }> => ({
      ok: true,
      locale: detectSupportedLocale(app.getLocale()),
    })
  );

  ipcMain.handle("set-ui-locale", (_event, locale: unknown): IpcResult => {
    currentUiLocale = detectSupportedLocale(String(locale ?? ""));
    updateTrayMenu();
    return { ok: true };
  });

  ipcMain.handle("get-api-key", (): IpcResult<{ apiKey: string }> => {
    try {
      return { ok: true, apiKey: readApiKey() };
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle("set-api-key", (_event, apiKey: unknown): IpcResult => {
    try {
      writeApiKey(validateApiKey(apiKey));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle(
    "transcribe-audio",
    async (_event, payload: unknown): Promise<IpcResult<{ text: string }>> => {
      try {
        const text = await transcribeAudio(validateTranscribePayload(payload));
        return { ok: true, text };
      } catch (error) {
        console.error("[transcribe-audio] error:", error);
        return { ok: false, error: getErrorMessage(error) };
      }
    }
  );

  ipcMain.handle(
    "clean-transcript",
    async (_event, payload: unknown): Promise<IpcResult<{ text: string }>> => {
      try {
        const text = await cleanTranscript(validateCleanTranscriptPayload(payload));
        return { ok: true, text };
      } catch (error) {
        console.error("[clean-transcript] error:", error);
        return { ok: false, error: getErrorMessage(error) };
      }
    }
  );

  ipcMain.handle("paste-text", async (_event, payload: unknown): Promise<IpcResult> => {
    try {
      const { text, paste, delayMs } = validatePastePayload(payload);
      clipboard.writeText(text);
      hideWindow({ force: true });

      if (!paste || process.platform !== "win32") return { ok: true };

      const psCmd =
        `$wshell = New-Object -ComObject wscript.shell; ` +
        `Start-Sleep -Milliseconds ${delayMs}; ` +
        `$wshell.SendKeys('^v')`;

      await runPowershell(psCmd);
      return { ok: true };
    } catch (error) {
      console.error("[paste-text] error:", error);
      return { ok: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle("hide-window", () => {
    hideWindow();
  });

  ipcMain.handle("set-overlay-busy", (_event, busy: unknown): IpcResult => {
    overlayBusy = Boolean(busy);
    if (overlayBusy) {
      revealCompactWindow();
    }
    return { ok: true };
  });

  ipcMain.handle("set-hotkey", (_event, accelerator: unknown): IpcResult =>
    registerHotkey(String(accelerator ?? ""))
  );

  ipcMain.handle(
    "get-start-at-login",
    (): IpcResult<{ enabled: boolean; available: boolean }> => {
      if (process.platform !== "win32" || !app.isPackaged) {
        return { ok: true, enabled: false, available: false };
      }

      try {
        const settings = app.getLoginItemSettings({
          path: process.execPath,
        });
        return {
          ok: true,
          enabled: settings.openAtLogin,
          available: true,
        };
      } catch (error) {
        return { ok: false, error: getErrorMessage(error) };
      }
    }
  );

  ipcMain.handle("set-start-at-login", (_event, enabled: unknown): IpcResult => {
    if (process.platform !== "win32" || !app.isPackaged) {
      return {
        ok: false,
        error: translate(currentUiLocale, "startupUnavailable"),
      };
    }

    try {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        path: process.execPath,
      });

      const settings = app.getLoginItemSettings({
        path: process.execPath,
      });
      if (settings.openAtLogin !== Boolean(enabled)) {
        throw new Error(translate(currentUiLocale, "startupNotApplied"));
      }

      return { ok: true };
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) };
    }
  });

  ipcMain.handle("focus-window", (): IpcResult => {
    if (!win) {
      return {
        ok: false,
        error: translate(currentUiLocale, "windowUnavailable"),
      };
    }
    showCompactWindow({ autoHide: true });
    return { ok: true };
  });

  ipcMain.handle("enable-focus", (): IpcResult => {
    if (!win) {
      return {
        ok: false,
        error: translate(currentUiLocale, "windowUnavailable"),
      };
    }
    showSettingsWindow();
    return { ok: true };
  });

  ipcMain.handle("disable-focus", (): IpcResult => {
    if (!win) {
      return {
        ok: false,
        error: translate(currentUiLocale, "windowUnavailable"),
      };
    }
    settingsVisible = false;
    placeWindowAtBottomRight(COMPACT_SIZE);
    win.setSkipTaskbar(true);
    win.setFocusable(false);
    scheduleCompactAutoHide();
    return { ok: true };
  });
}

function showCompactWindow(options: { autoHide?: boolean } = {}): void {
  revealCompactWindow();
  if (options.autoHide) scheduleCompactAutoHide();
}

function revealCompactWindow(): void {
  if (!win) return;
  clearCompactAutoHide();
  settingsVisible = false;
  if (win.isMinimized()) win.restore();
  win.setOpacity(1);
  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  placeWindowAtBottomRight(COMPACT_SIZE);
  win.setSkipTaskbar(true);
  win.showInactive();
  win.moveTop();
}

function openSettingsWindow(): void {
  if (!win) return;
  showSettingsWindow();
  sendOpenSettings();
  setTimeout(sendOpenSettings, SETTINGS_OPEN_EVENT_DELAY_MS);
}

function showSettingsWindow(): void {
  if (!win) return;
  clearCompactAutoHide();
  settingsVisible = true;
  ignoreSettingsBlurUntil = Date.now() + SETTINGS_BLUR_GRACE_MS;
  win.setSkipTaskbar(false);
  win.setFocusable(true);
  placeWindowAtCenter(SETTINGS_SIZE);
  win.show();
  win.moveTop();
  win.focus();
}

function sendOpenSettings(): void {
  if (!win || win.isDestroyed()) return;
  win.webContents.send("open-settings");
}

function hideWindow(options: { force?: boolean } = {}): void {
  if (overlayBusy && !options.force) return;
  clearCompactAutoHide();
  settingsVisible = false;
  win?.setSkipTaskbar(true);
  win?.hide();
}

function scheduleCompactAutoHide(): void {
  clearCompactAutoHide();
  compactAutoHideTimer = setTimeout(() => {
    compactAutoHideTimer = null;
    if (!settingsVisible && !overlayBusy) win?.hide();
  }, COMPACT_AUTO_HIDE_MS);
}

function clearCompactAutoHide(): void {
  if (compactAutoHideTimer) clearTimeout(compactAutoHideTimer);
  compactAutoHideTimer = null;
}

function placeWindowAtBottomRight(size: { width: number; height: number }): void {
  if (!win) return;

  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { workArea } = display;
  win.setBounds({
    width: size.width,
    height: size.height,
    x: Math.round(workArea.x + workArea.width - size.width - WINDOW_MARGIN),
    y: Math.round(workArea.y + workArea.height - size.height - WINDOW_MARGIN),
  });
}

function placeWindowAtCenter(size: { width: number; height: number }): void {
  if (!win) return;

  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { workArea } = display;
  win.setBounds({
    width: size.width,
    height: size.height,
    x: Math.round(workArea.x + (workArea.width - size.width) / 2),
    y: Math.round(workArea.y + (workArea.height - size.height) / 2),
  });
}

function secureSettingsPath(): string {
  return path.join(app.getPath("userData"), "secure-settings.json");
}

function readApiKey(): string {
  const filePath = secureSettingsPath();
  if (!fs.existsSync(filePath)) return "";

  const raw = fs.readFileSync(filePath, "utf8");
  const data = JSON.parse(raw) as { encrypted?: string };
  if (!data.encrypted) return "";

  return safeStorage.decryptString(Buffer.from(data.encrypted, "base64"));
}

function writeApiKey(apiKey: string): void {
  const filePath = secureSettingsPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  if (!apiKey) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    return;
  }

  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error(translate(currentUiLocale, "secureStorageUnavailable"));
  }

  const encrypted = safeStorage.encryptString(apiKey).toString("base64");
  fs.writeFileSync(filePath, JSON.stringify({ encrypted }, null, 2), "utf8");
}

function validateApiKey(value: unknown): string {
  const apiKey = String(value ?? "").trim();
  if (apiKey.length > 500) {
    throw new Error(translate(currentUiLocale, "apiKeyTooLong"));
  }
  return apiKey;
}

function validateTranscribePayload(payload: unknown): TranscribePayload {
  if (!payload || typeof payload !== "object") {
    throw new Error(translate(currentUiLocale, "invalidAudio"));
  }

  const obj = payload as Record<string, unknown>;
  const audio = obj.audio;
  if (!(audio instanceof ArrayBuffer) && !ArrayBuffer.isView(audio)) {
    throw new Error(translate(currentUiLocale, "invalidAudio"));
  }

  const language = obj.language == null ? null : String(obj.language).trim();
  if (language && !/^[a-z]{2,8}(-[A-Za-z0-9]{2,8})?$/.test(language)) {
    throw new Error(translate(currentUiLocale, "invalidLanguage"));
  }

  return {
    audio,
    mimeType: String(obj.mimeType || "audio/webm"),
    language,
  };
}

function validateCleanTranscriptPayload(payload: unknown): CleanTranscriptPayload {
  if (!payload || typeof payload !== "object") {
    throw new Error(translate(currentUiLocale, "invalidCleanupPayload"));
  }

  const obj = payload as Record<string, unknown>;
  const text = String(obj.text ?? "").trim();
  if (!text) throw new Error(translate(currentUiLocale, "textEmpty"));
  if (text.length > 20000) {
    throw new Error(translate(currentUiLocale, "textTooLong"));
  }

  return {
    text,
    glossary: validateGlossary(obj.glossary),
  };
}

function validateGlossary(value: unknown): GlossaryEntry[] {
  if (!Array.isArray(value)) return [];

  const entries: GlossaryEntry[] = [];
  const seen = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const from = String(obj.from ?? "").replace(/\s+/g, " ").trim();
    const to = String(obj.to ?? "").replace(/\s+/g, " ").trim();
    const key = from.toLocaleLowerCase();
    if (!from || !to || seen.has(key)) continue;
    seen.add(key);
    entries.push({ from, to });
  }

  return entries.slice(0, 100);
}

async function transcribeAudio(payload: TranscribePayload): Promise<string> {
  const apiKey = readApiKey();
  if (!apiKey) throw new Error(translate(currentUiLocale, "missingApiKey"));

  const audio = toUint8Array(payload.audio);
  if (audio.byteLength === 0) {
    throw new Error(translate(currentUiLocale, "audioEmpty"));
  }
  if (audio.byteLength > 25 * 1024 * 1024) {
    throw new Error(translate(currentUiLocale, "audioTooLarge"));
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);

  try {
    const form = new FormData();
    const blob = new Blob([audio], { type: payload.mimeType || "audio/webm" });
    form.append("file", blob, "audio.webm");
    form.append("model", GROQ_TRANSCRIPTION_MODEL);
    if (payload.language) form.append("language", payload.language);

    const response = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: controller.signal,
      }
    );

    const body = await response.text();
    if (!response.ok) throw new Error(`Groq ${response.status}: ${body}`);

    try {
      const data = JSON.parse(body) as { text?: unknown };
      return String(data.text ?? "");
    } catch {
      return body;
    }
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(translate(currentUiLocale, "transcriptionTimeout"));
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function cleanTranscript(payload: CleanTranscriptPayload): Promise<string> {
  const apiKey = readApiKey();
  if (!apiKey) throw new Error(translate(currentUiLocale, "missingApiKey"));

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GROQ_CLEANUP_MODEL,
        temperature: 0.1,
        max_tokens: 1200,
        messages: [
          {
            role: "system",
            content:
              "Clean a speech-to-text transcript for paste. Return only the cleaned text. " +
              "Keep the original language, meaning, numbers, code, names, and technical terms. " +
              "Remove filler words, duplicated phrases, and false starts. Do not summarize.",
          },
          {
            role: "user",
            content: buildCleanupPrompt(payload),
          },
        ],
      }),
      signal: controller.signal,
    });

    const body = await response.text();
    if (!response.ok) throw new Error(`Groq ${response.status}: ${body}`);

    const data = JSON.parse(body) as {
      choices?: Array<{ message?: { content?: unknown } }>;
    };
    const cleaned = String(data.choices?.[0]?.message?.content ?? "").trim();
    return cleaned || payload.text;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(translate(currentUiLocale, "cleanupTimeout"));
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

function buildCleanupPrompt(payload: CleanTranscriptPayload): string {
  const glossary = payload.glossary.length
    ? payload.glossary.map((entry) => `- ${entry.from} => ${entry.to}`).join("\n")
    : "- none";

  return `Glossary replacements:\n${glossary}\n\nTranscript:\n${payload.text}`;
}

function validatePastePayload(payload: unknown): {
  text: string;
  paste: boolean;
  delayMs: number;
} {
  if (!payload || typeof payload !== "object") {
    throw new Error(translate(currentUiLocale, "invalidPayload"));
  }

  const obj = payload as Record<string, unknown>;
  const text = String(obj.text ?? "");
  if (text.length > 20000) {
    throw new Error(translate(currentUiLocale, "textTooLong"));
  }

  return {
    text,
    paste: Boolean(obj.paste),
    delayMs: clampNumber(Number(obj.delayMs ?? 180), 0, 1000),
  };
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function toUint8Array(value: ArrayBuffer | ArrayBufferView): Uint8Array {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}

function normalizeHotkey(accelerator: string): string | null {
  const acc = accelerator.trim() || "Control+Space";
  if (acc.length > 80) return null;
  if (!/^[A-Za-z0-9+_\-\s]+$/.test(acc)) return null;
  return acc;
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

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

if (squirrelStartup) {
  app.quit();
} else {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on("second-instance", (_event, commandLine) => {
      if (commandLine.includes(OPEN_SETTINGS_ARG)) {
        openSettingsWindow();
      } else {
        showCompactWindow({ autoHide: true });
      }
    });

    app.whenReady().then(() => {
      if (process.platform === "win32") {
        app.setAppUserModelId("com.voxtidy.desktop");
      }
      currentUiLocale = detectSupportedLocale(app.getLocale());
      setupIpc();
      createWindow();
      createTray();
      registerHotkey(currentHotkey);
    });

    app.on("window-all-closed", () => {
      // Keep the tray app alive.
    });
    app.on("will-quit", () => globalShortcut.unregisterAll());
  }
}
