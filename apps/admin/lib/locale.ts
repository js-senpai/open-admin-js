const STORAGE_KEY = "openadminjs.locale";

export const SUPPORTED_UI_LOCALES = ["en", "ru"] as const;
export type SupportedUiLocale = (typeof SUPPORTED_UI_LOCALES)[number];
export const LOCALE_LABELS: Record<string, string> = { en: "English", ru: "Русский" };

function validLocale(value: string): boolean {
  if (!value || value.length > 64) return false;
  try { return Intl.getCanonicalLocales(value).length === 1; } catch { return false; }
}

/** BCP-47 locale for resource labels; preserve valid plugin-registered locale codes. */
export function getUiLocale(): string {
  if (typeof window === "undefined") return "en";
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value && validLocale(value) ? value : "en";
  } catch { return "en"; }
}

/** Return whether the selected built-in locale was actually persisted. */
export function setUiLocale(locale: string): boolean {
  if (!SUPPORTED_UI_LOCALES.includes(locale as SupportedUiLocale)) return false;
  return persistLocale(locale);
}

function persistLocale(locale: string): boolean {
  if (typeof window === "undefined" || !validLocale(locale)) return false;
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
    return window.localStorage.getItem(STORAGE_KEY) === locale;
  } catch { return false; }
}

/** Explicit plugin extension; refresh the page to apply resource labels. */
export function registerAndApplyLocale(locale: string): void {
  persistLocale(locale);
}
