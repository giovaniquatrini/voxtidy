import {
  detectSupportedLocale,
  resolveUiLocale,
  translate,
  type MessageKey,
  type SupportedLocale,
  type UiLanguage,
} from "../shared/i18n";

const systemLocale = detectSupportedLocale(navigator.language);
let preference: UiLanguage = "system";

export function setUiLanguage(uiLanguage: UiLanguage): void {
  preference = uiLanguage;
}

export function getSystemLocale(): SupportedLocale {
  return systemLocale;
}

export function getCurrentLocale(): SupportedLocale {
  return resolveUiLocale(preference, systemLocale);
}

export function t(key: MessageKey): string {
  return translate(getCurrentLocale(), key);
}
