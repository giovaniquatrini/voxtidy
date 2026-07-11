import type { UiLanguage } from "../shared/i18n";
import {
  consumeLegacyApiKey,
  loadSettings,
  updateSettings,
  type Settings,
} from "./settings/store";
import type { CleanupMode, GlossaryEntry } from "./text/textManager";
import { createLevelMeter, type LevelMeter } from "./audio/levelMeter";
import { getSystemLocale, t } from "./i18n";

type SettingsHandlers = {
  closeSettings: () => void;
  onSaved: (settings: Settings) => void | Promise<void>;
};

let activeLevelMeter: LevelMeter | null = null;
let activeModalObserver: MutationObserver | null = null;

function stopLevelMonitoring(): void {
  activeLevelMeter?.stop();
  activeLevelMeter = null;
  activeModalObserver?.disconnect();
  activeModalObserver = null;
}

export async function mountSettings({
  closeSettings,
  onSaved,
}: SettingsHandlers): Promise<void> {
  const modal = document.getElementById("gv-settings-modal");
  if (!modal) {
    console.error("Settings modal not found");
    return;
  }

  // Release any microphone stream left over from a previous open.
  stopLevelMonitoring();

  const cfg = loadSettings();
  const [savedApiKey, startAtLoginState, appIconResult, microphones] =
    await Promise.all([
      loadApiKey(),
      window.system.getStartAtLogin(),
      window.system.getAppIcon(),
      listMicrophones(),
    ]);

  modal.replaceChildren();

  const apiKey = input("password", savedApiKey);
  apiKey.autocomplete = "off";
  const hotkey = input("text", cfg.hotkey);
  const pasteDelay = input("number", String(cfg.autoPasteDelayMs));
  pasteDelay.min = "50";
  pasteDelay.max = "500";
  pasteDelay.step = "10";

  const interfaceLanguage = select([
    [
      "system",
      `${t("languageSystem")} (${localeName(getSystemLocale())})`,
    ],
    ["pt-BR", t("languagePortuguese")],
    ["en", t("languageEnglish")],
    ["es", t("languageSpanish")],
  ]);
  interfaceLanguage.value = cfg.uiLanguage;

  const transcriptionLanguage = select([
    ["", t("automatic")],
    ["pt", t("languagePortuguese")],
    ["en", t("languageEnglish")],
    ["es", t("languageSpanish")],
  ]);
  transcriptionLanguage.value = cfg.language ?? "";

  const microphone = select([
    ["", t("microphoneDefault")],
    ...microphones.map(
      (device, index): [string, string] => [
        device.deviceId,
        device.label || t("microphoneFallback", { index: index + 1 }),
      ]
    ),
  ]);
  microphone.value = cfg.micDeviceId ?? "";

  const levelMask = document.createElement("div");
  levelMask.className = "gv-level-mask";
  const level = document.createElement("div");
  level.className = "gv-level";
  level.setAttribute("aria-hidden", "true");
  level.appendChild(levelMask);

  const micControl = document.createElement("div");
  micControl.className = "gv-mic-control";
  micControl.append(microphone, level);
  const micField = field(t("microphone"), t("microphoneHelp"), micControl);

  const setLevel = (value: number) => {
    levelMask.style.width = `${Math.round((1 - value) * 100)}%`;
  };

  const autoPaste = checkbox(cfg.autoPaste);
  const startAtLogin = checkbox(
    startAtLoginState.ok && startAtLoginState.enabled
  );
  startAtLogin.disabled =
    !startAtLoginState.ok || !startAtLoginState.available;
  const autoPunctuation = checkbox(cfg.autoPunctuation);
  const glossary = textarea(formatGlossary(cfg.glossary));
  glossary.placeholder = t("glossaryPlaceholder");

  const header = document.createElement("header");
  header.className = "gv-settings-header";

  const identity = document.createElement("div");
  identity.className = "gv-settings-identity";
  const logo = document.createElement("div");
  logo.className = "gv-settings-logo";
  if (appIconResult.ok) {
    const image = document.createElement("img");
    image.src = appIconResult.dataUrl;
    image.alt = "";
    logo.appendChild(image);
  } else {
    logo.textContent = "V";
  }
  const heading = document.createElement("div");
  const title = document.createElement("h1");
  title.textContent = `${t("appName")} ${t("settingsTitle")}`;
  const subtitle = document.createElement("p");
  subtitle.textContent = t("settingsSubtitle");
  heading.append(title, subtitle);
  identity.append(logo, heading);

  const closeIcon = document.createElement("button");
  closeIcon.className = "gv-icon-button";
  closeIcon.type = "button";
  closeIcon.title = t("cancel");
  closeIcon.setAttribute("aria-label", t("cancel"));
  closeIcon.textContent = "×";
  closeIcon.onclick = closeSettings;
  header.append(identity, closeIcon);

  const tabList = document.createElement("div");
  tabList.className = "gv-tabs";
  tabList.setAttribute("role", "tablist");
  const generalTab = tabButton(t("generalTab"), true);
  const cleanupTab = tabButton(t("cleanupTab"), false);
  tabList.append(generalTab, cleanupTab);

  const content = document.createElement("div");
  content.className = "gv-settings-content";

  const generalPanel = document.createElement("section");
  generalPanel.className = "gv-tab-panel active";
  generalPanel.setAttribute("role", "tabpanel");

  const apiControl = document.createElement("div");
  apiControl.className = "gv-input-action";
  const revealKey = document.createElement("button");
  revealKey.type = "button";
  revealKey.className = "gv-field-action";
  revealKey.textContent = t("show");
  revealKey.onclick = () => {
    const visible = apiKey.type === "text";
    apiKey.type = visible ? "password" : "text";
    revealKey.textContent = visible ? t("show") : t("hide");
  };
  apiControl.append(apiKey, revealKey);

  const delayControl = document.createElement("div");
  delayControl.className = "gv-input-suffix";
  const delaySuffix = document.createElement("span");
  delaySuffix.textContent = t("milliseconds");
  delayControl.append(pasteDelay, delaySuffix);

  const generalGrid = document.createElement("div");
  generalGrid.className = "gv-settings-grid";
  generalGrid.append(
    field(t("apiKey"), t("apiKeyHelp"), apiControl, true),
    field(
      t("interfaceLanguage"),
      t("interfaceLanguageHelp"),
      interfaceLanguage
    ),
    field(
      t("transcriptionLanguage"),
      t("transcriptionLanguageHelp"),
      transcriptionLanguage
    ),
    micField,
    field(t("hotkey"), t("hotkeyHelp"), hotkey),
    field(t("pasteDelay"), t("pasteDelayHelp"), delayControl),
    switchField(t("autoPaste"), t("autoPasteHelp"), autoPaste),
    switchField(
      t("startWithWindows"),
      startAtLogin.disabled ? t("packagedOnly") : t("startWithWindowsHelp"),
      startAtLogin
    )
  );
  generalPanel.appendChild(generalGrid);

  const cleanupPanel = document.createElement("section");
  cleanupPanel.className = "gv-tab-panel";
  cleanupPanel.setAttribute("role", "tabpanel");

  const modeControl = document.createElement("div");
  modeControl.className = "gv-mode-control";
  const modeInputs = [
    modeOption("off", t("cleanupOff"), t("cleanupOffHelp"), cfg.cleanupMode),
    modeOption(
      "light",
      t("cleanupLight"),
      t("cleanupLightHelp"),
      cfg.cleanupMode
    ),
    modeOption(
      "smart",
      t("cleanupSmart"),
      t("cleanupSmartHelp"),
      cfg.cleanupMode
    ),
  ];
  modeControl.append(...modeInputs.map((item) => item.label));

  cleanupPanel.append(
    field(t("cleanupMode"), t("cleanupModeHelp"), modeControl, true),
    switchField(
      t("punctuation"),
      t("punctuationHelp"),
      autoPunctuation
    ),
    field(t("glossary"), t("glossaryHelp"), glossary, true)
  );

  content.append(generalPanel, cleanupPanel);

  const footer = document.createElement("footer");
  footer.className = "gv-settings-footer";
  const cancel = button(t("cancel"), "secondary");
  const save = button(t("saveChanges"), "primary");
  cancel.onclick = closeSettings;
  footer.append(cancel, save);

  generalTab.onclick = () =>
    activateTab(generalTab, cleanupTab, generalPanel, cleanupPanel);
  cleanupTab.onclick = () =>
    activateTab(cleanupTab, generalTab, cleanupPanel, generalPanel);

  save.onclick = async () => {
    setSaving(true);
    try {
      const keyResult = await window.groqvoice.setApiKey(apiKey.value.trim());
      if ("error" in keyResult) {
        toast(keyResult.error);
        return;
      }

      const next = updateSettings({
        uiLanguage: interfaceLanguage.value as UiLanguage,
        hotkey: hotkey.value.trim() || "Control+Space",
        language: transcriptionLanguage.value || null,
        autoPaste: autoPaste.checked,
        autoPasteDelayMs: clamp(Number(pasteDelay.value), 50, 500),
        autoPunctuation: autoPunctuation.checked,
        cleanupMode: selectedMode(modeInputs),
        glossary: parseGlossary(glossary.value),
        micDeviceId: microphone.value || null,
      });

      const hotkeyResult = await window.system.setHotkey(next.hotkey);
      if ("error" in hotkeyResult) {
        toast(hotkeyResult.error);
        return;
      }

      if (!startAtLogin.disabled) {
        const startupResult = await window.system.setStartAtLogin(
          startAtLogin.checked
        );
        if ("error" in startupResult) {
          toast(startupResult.error);
          return;
        }
      }

      closeSettings();
      await onSaved(next);
    } finally {
      setSaving(false);
    }
  };

  modal.append(header, tabList, content, footer);

  activeLevelMeter = createLevelMeter({ onLevel: setLevel });
  void activeLevelMeter.setDevice(microphone.value || null);
  microphone.onchange = () =>
    void activeLevelMeter?.setDevice(microphone.value || null);

  // Every close path removes the "open" class; use it to release the mic.
  activeModalObserver = new MutationObserver(() => {
    if (!modal.classList.contains("open")) stopLevelMonitoring();
  });
  activeModalObserver.observe(modal, {
    attributes: true,
    attributeFilter: ["class"],
  });

  function setSaving(saving: boolean) {
    save.disabled = saving;
    cancel.disabled = saving;
    save.textContent = saving ? t("saving") : t("saveChanges");
  }
}

function field(
  label: string,
  help: string,
  control: HTMLElement,
  wide = false
): HTMLElement {
  const wrapper = document.createElement("label");
  wrapper.className = wide ? "gv-field gv-field-wide" : "gv-field";
  const copy = document.createElement("span");
  copy.className = "gv-field-copy";
  const title = document.createElement("strong");
  title.textContent = label;
  const description = document.createElement("small");
  description.textContent = help;
  copy.append(title, description);
  wrapper.append(copy, control);
  return wrapper;
}

function switchField(
  label: string,
  help: string,
  input: HTMLInputElement
): HTMLElement {
  const wrapper = document.createElement("label");
  wrapper.className = "gv-switch-field";
  const copy = document.createElement("span");
  copy.className = "gv-field-copy";
  const title = document.createElement("strong");
  title.textContent = label;
  const description = document.createElement("small");
  description.textContent = help;
  copy.append(title, description);

  const toggle = document.createElement("span");
  toggle.className = "gv-switch";
  const track = document.createElement("span");
  track.className = "gv-switch-track";
  toggle.append(input, track);
  wrapper.append(copy, toggle);
  return wrapper;
}

function modeOption(
  value: CleanupMode,
  labelText: string,
  help: string,
  selected: CleanupMode
): { label: HTMLLabelElement; input: HTMLInputElement } {
  const label = document.createElement("label");
  label.className = "gv-mode-option";
  const input = document.createElement("input");
  input.type = "radio";
  input.name = "cleanup-mode";
  input.value = value;
  input.checked = value === selected;
  const copy = document.createElement("span");
  const title = document.createElement("strong");
  title.textContent = labelText;
  const description = document.createElement("small");
  description.textContent = help;
  copy.append(title, description);
  label.append(input, copy);
  return { label, input };
}

function selectedMode(
  options: Array<{ input: HTMLInputElement }>
): CleanupMode {
  return (
    options.find((option) => option.input.checked)?.input.value ?? "light"
  ) as CleanupMode;
}

function activateTab(
  activeTab: HTMLButtonElement,
  inactiveTab: HTMLButtonElement,
  activePanel: HTMLElement,
  inactivePanel: HTMLElement
): void {
  activeTab.classList.add("active");
  activeTab.setAttribute("aria-selected", "true");
  inactiveTab.classList.remove("active");
  inactiveTab.setAttribute("aria-selected", "false");
  activePanel.classList.add("active");
  inactivePanel.classList.remove("active");
}

function tabButton(label: string, active: boolean): HTMLButtonElement {
  const tab = document.createElement("button");
  tab.type = "button";
  tab.className = active ? "gv-tab active" : "gv-tab";
  tab.textContent = label;
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-selected", String(active));
  return tab;
}

function input(type: string, value: string): HTMLInputElement {
  const element = document.createElement("input");
  element.className = "gv-input";
  element.type = type;
  element.value = value;
  return element;
}

function checkbox(checked: boolean): HTMLInputElement {
  const element = document.createElement("input");
  element.type = "checkbox";
  element.checked = checked;
  return element;
}

function select(items: Array<[string, string]>): HTMLSelectElement {
  const element = document.createElement("select");
  element.className = "gv-select";
  for (const [value, label] of items) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    element.appendChild(option);
  }
  return element;
}

function textarea(value: string): HTMLTextAreaElement {
  const element = document.createElement("textarea");
  element.className = "gv-textarea";
  element.value = value;
  element.spellcheck = false;
  return element;
}

function button(
  label: string,
  type: "primary" | "secondary"
): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className =
    type === "primary" ? "gv-btn-primary" : "gv-btn-secondary";
  element.textContent = label;
  return element;
}

function parseGlossary(value: string): GlossaryEntry[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.includes("=>") ? "=>" : ",";
      const [from = "", to = ""] = line.split(separator);
      return { from: from.trim(), to: to.trim() };
    })
    .filter((entry) => entry.from && entry.to)
    .slice(0, 100);
}

function formatGlossary(glossary: GlossaryEntry[]): string {
  return glossary.map((entry) => `${entry.from} => ${entry.to}`).join("\n");
}

function localeName(locale: string): string {
  if (locale === "pt-BR") return t("languagePortuguese");
  if (locale === "es") return t("languageSpanish");
  return t("languageEnglish");
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function toast(message: string): void {
  const element = document.querySelector(".gv-toast") as HTMLElement | null;
  if (!element) return;
  element.textContent = message;
  element.classList.add("show");
  setTimeout(() => element.classList.remove("show"), 2200);
}

async function listMicrophones(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];

  try {
    let inputs = filterMicrophones(
      await navigator.mediaDevices.enumerateDevices()
    );

    // Device labels are hidden until microphone permission is granted once.
    if (inputs.some((device) => !device.label)) {
      const stream: MediaStream | null = await navigator.mediaDevices
        .getUserMedia({ audio: true })
        .catch(() => null);
      stream?.getTracks().forEach((track) => track.stop());
      inputs = filterMicrophones(
        await navigator.mediaDevices.enumerateDevices()
      );
    }

    return inputs;
  } catch {
    return [];
  }
}

function filterMicrophones(devices: MediaDeviceInfo[]): MediaDeviceInfo[] {
  return devices.filter(
    (device) =>
      device.kind === "audioinput" &&
      Boolean(device.deviceId) &&
      device.deviceId !== "default" &&
      device.deviceId !== "communications"
  );
}

async function loadApiKey(): Promise<string> {
  const current = await window.groqvoice.getApiKey();
  if (current.ok && current.apiKey) return current.apiKey;

  const legacy = consumeLegacyApiKey();
  if (!legacy) return "";

  const migrated = await window.groqvoice.setApiKey(legacy);
  return migrated.ok ? legacy : "";
}
