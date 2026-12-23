import "./ui/styles.css";
import { getCurrentWindow } from "@tauri-apps/api/window";
import iconUrl from "../../assets/icon-128.png";
import type { UiLanguage } from "../shared/i18n";
import {
  engine,
  say,
  type CleanupMode,
  type GlossaryEntry,
} from "./engine";
import { getSystemLocale, setUiLanguage, t } from "./i18n";

const LEVEL_INTERVAL_MS = 50;

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeSettings();
});
void showSettings();

function closeSettings(): void {
  void getCurrentWindow().close();
}

async function showSettings(): Promise<void> {
  const page = await engine.loadSettings();
  const cfg = page.settings;
  setUiLanguage(cfg.uiLanguage);

  const modal = document.createElement("div");
  modal.className = "gv-modal";
  const toastElement = document.createElement("div");
  toastElement.className = "gv-toast";
  document.body.replaceChildren(modal, toastElement);


  const apiKey = input("password", page.apiKey);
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
    ...page.microphones.map((name): [string, string] => [name, name]),
  ]);
  microphone.value = cfg.microphone ?? "";
  // The saved microphone may be unplugged; the default one is used then.
  if (microphone.selectedIndex < 0) microphone.value = "";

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
  const startAtLogin = checkbox(page.startAtLogin);
  const autoPunctuation = checkbox(cfg.autoPunctuation);
  const glossary = textarea(formatGlossary(cfg.glossary));
  glossary.placeholder = t("glossaryPlaceholder");

  const header = document.createElement("header");
  header.className = "gv-settings-header";
  header.dataset.tauriDragRegion = "";

  const identity = document.createElement("div");
  identity.className = "gv-settings-identity";
  const logo = document.createElement("div");
  logo.className = "gv-settings-logo";
  const image = document.createElement("img");
  image.src = iconUrl;
  image.alt = "";
  logo.appendChild(image);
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
      t("startWithWindowsHelp"),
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
      await engine.saveSettings(
        {
          uiLanguage: interfaceLanguage.value as UiLanguage,
          hotkey: hotkey.value,
          language: transcriptionLanguage.value || null,
          autoPaste: autoPaste.checked,
          autoPasteDelayMs: Math.round(Number(pasteDelay.value)) || 0,
          autoPunctuation: autoPunctuation.checked,
          cleanupMode: selectedMode(modeInputs),
          glossary: parseGlossary(glossary.value),
          microphone: microphone.value || null,
        },
        apiKey.value,
        startAtLogin.checked
      );
      closeSettings();
    } catch (error) {
      toast(say(error));
    } finally {
      setSaving(false);
    }
  };

  modal.append(header, tabList, content, footer);

  const previewMicrophone = (): Promise<unknown> =>
    engine
      .previewMicrophone(microphone.value || null)
      .catch((error: unknown) => toast(say(error)));
  microphone.onchange = previewMicrophone;
  void previewMicrophone();
  window.setInterval(() => {
    void engine.previewLevel().then(setLevel);
  }, LEVEL_INTERVAL_MS);

  if (!page.hotkeyActive) toast(t("hotkeyUnavailable"));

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

function toast(message: string): void {
  const element = document.querySelector(".gv-toast") as HTMLElement | null;
  if (!element) return;
  element.textContent = message;
  element.classList.add("show");
  setTimeout(() => element.classList.remove("show"), 4000);
}
