import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hindi, translate, type Key, type Lang } from '@atithi/i18n';

interface I18n {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (k: Key) => string;
  /** Any phrase in the chosen language; unknown phrases (names, dishes) stay as they are. */
  tr: (s: string) => string;
}
const Ctx = createContext<I18n>({ lang: 'en', setLang: () => undefined, t: (k) => translate('en', k), tr: (s) => s });
export const useT = () => useContext(Ctx);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');
  useEffect(() => {
    void AsyncStorage.getItem('lang').then((v) => (v === 'hi' || v === 'en') && setLangState(v));
  }, []);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    void AsyncStorage.setItem('lang', l);
  }, []);
  const value = useMemo(() => ({ lang, setLang, t: (k: Key) => translate(lang, k), tr: (s: string) => (lang === 'hi' ? (hindi(s) ?? s) : s) }), [lang, setLang]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
