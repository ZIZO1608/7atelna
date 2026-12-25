import { useCallback, useLayoutEffect, useState } from 'preact/hooks';
import { recall, remember } from './store.ts';
import { WORDS, type WordKey } from './words.ts';

export type Lang = 'ar' | 'en';
export type Say = (key: WordKey, values?: Record<string, string | number>) => string;

/** Keeps a name in the other script from shuffling the words around it. The marks themselves are invisible. */
const isolate = (value: string): string => `\u2068${value}\u2069`;

export const say = (lang: Lang, key: WordKey, values: Record<string, string | number> = {}): string =>
  WORDS[key][lang === 'ar' ? 0 : 1].replace(/\{(\w+)\}/g, (_, name: string) => {
    const value = values[name] ?? '';
    return typeof value === 'number' ? String(value) : isolate(value);
  });

const firstLang = (): Lang => {
  const chosen = recall('lang');
  if (chosen === 'ar' || chosen === 'en') return chosen;
  return navigator.language.toLowerCase().startsWith('ar') ? 'ar' : 'en';
};

/** The page's language, kept on <html> too so the browser, the tour and the fonts follow it. */
export const useLang = () => {
  const [lang, setLang] = useState<Lang>(firstLang);
  useLayoutEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  const t: Say = useCallback((key, values) => say(lang, key, values), [lang]);
  const flip = useCallback(() => {
    setLang((now) => {
      const next = now === 'ar' ? 'en' : 'ar';
      remember('lang', next);
      return next;
    });
  }, []);
  return { lang, t, flip };
};

/** "From Maya", "From Maya and one more", "From Maya and 11 more". */
export const sayBy = (t: Say, name: string, others: number): string =>
  others <= 0 ? t('by', { name }) : others === 1 ? t('byOne', { name }) : t('byMore', { name, n: others });
