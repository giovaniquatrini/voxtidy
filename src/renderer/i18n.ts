import {
  resolveUiLocale,
  translate,
  type MessageKey,
  type SupportedLocale,
  type UiLanguage,
} from "../shared/i18n";

let systemLocale: SupportedLocale = "en";
let preference: UiLanguage = "system";

export function configureI18n(
  detectedSystemLocale: SupportedLocale,
  uiLanguage: UiLanguage
): void {
  systemLocale = detectedSystemLocale;
  preference = uiLanguage;
}

export function setUiLanguage(uiLanguage: UiLanguage): void {
  preference = uiLanguage;
}

export function getSystemLocale(): SupportedLocale {
  return systemLocale;
}

export function getCurrentLocale(): SupportedLocale {
  return resolveUiLocale(preference, systemLocale);
}

export function t(
  key: MessageKey,
  params?: Record<string, string | number>
): string {
  return translate(getCurrentLocale(), key, params);
}
