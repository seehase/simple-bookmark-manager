/* eslint-disable react-refresh/only-export-components */

import { SUPPORTED_LOCALES, type SupportedLocale } from '@sbm/shared';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { de } from './locales/de';
import { en, type TranslationDict, type TranslationKey } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { nl } from './locales/nl';

export interface LocaleMeta {
  code: SupportedLocale;
  nativeLabel: string;
  messages: TranslationDict;
}

/**
 * Extensible locale registry: add a new language by creating locales/<code>.ts,
 * adding <code> to SUPPORTED_LOCALES in @sbm/shared, and registering it here.
 */
export const LOCALE_REGISTRY: ReadonlyArray<LocaleMeta> = [
  { code: 'en', nativeLabel: 'English', messages: en },
  { code: 'de', nativeLabel: 'Deutsch', messages: de },
  { code: 'fr', nativeLabel: 'Français', messages: fr },
  { code: 'es', nativeLabel: 'Español', messages: es },
  { code: 'nl', nativeLabel: 'Nederlands', messages: nl },
];

const MESSAGES_BY_LOCALE: Record<SupportedLocale, TranslationDict> = {
  en,
  de,
  fr,
  es,
  nl,
};

const STORAGE_KEY = 'sbm_lang';

export function isSupportedLocale(value: string | null | undefined): value is SupportedLocale {
  return Boolean(value && (SUPPORTED_LOCALES as readonly string[]).includes(value));
}

export function detectInitialLocale(): SupportedLocale {
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (isSupportedLocale(saved)) return saved;
    } catch {
      // Ignore storage access errors
    }
    const nav = window.navigator?.language?.slice(0, 2).toLowerCase();
    if (isSupportedLocale(nav)) return nav;
  }
  return 'en';
}

export function translate(
  locale: SupportedLocale,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const dict = MESSAGES_BY_LOCALE[locale] ?? en;
  let text = dict[key] ?? en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return text;
}

interface I18nContextValue {
  locale: SupportedLocale;
  setLocale: (next: SupportedLocale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  locales: ReadonlyArray<LocaleMeta>;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  t: (key, vars) => translate('en', key, vars),
  locales: LOCALE_REGISTRY,
});

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale?: SupportedLocale;
  children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<SupportedLocale>(
    () => initialLocale ?? detectInitialLocale(),
  );

  const setLocale = useCallback((next: SupportedLocale) => {
    setLocaleState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore
      }
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
    [locale],
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, t, locales: LOCALE_REGISTRY }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
