import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as SecureStore from 'expo-secure-store';
import en from './locales/en.json';
import id from './locales/id.json';
import my from './locales/my.json';

export const SUPPORTED_LOCALES = ['en', 'id', 'my'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

const LOCALE_KEY = 'bluetape.locale';

export const languageOptions: Array<{ locale: SupportedLocale; nativeName: string }> = [
  { locale: 'en', nativeName: 'English' },
  { locale: 'id', nativeName: 'Bahasa Indonesia' },
  { locale: 'my', nativeName: 'မြန်မာ' },
];

export function isSupportedLocale(value: string): value is SupportedLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

function initialLocale(): SupportedLocale {
  try {
    const device = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);
    if (isSupportedLocale(device)) return device;
  } catch {
    // fall through to English
  }
  return 'en';
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    id: { translation: id },
    my: { translation: my },
  },
  lng: initialLocale(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  returnNull: false,
  compatibilityJSON: 'v4',
});

/** Restores the account's saved UI locale before the first screen paints. */
export async function restoreLocale(): Promise<void> {
  const saved = await SecureStore.getItemAsync(LOCALE_KEY).catch(() => null);
  if (saved && isSupportedLocale(saved) && i18n.language !== saved) {
    await i18n.changeLanguage(saved);
  }
}

/** Applies and persists a locale. The profile PATCH is the account-level copy. */
export async function setLocale(locale: SupportedLocale): Promise<void> {
  await i18n.changeLanguage(locale);
  await SecureStore.setItemAsync(LOCALE_KEY, locale).catch(() => undefined);
}

export default i18n;
