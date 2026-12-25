import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { vars } from 'nativewind';
import { cssVars, setScheme, type Scheme } from '@atithi/tokens';

/** The app's design tokens, all from `@atithi/tokens` (blue and white, light and dark). */
export * from '@atithi/tokens';

export type ThemePref = 'system' | Scheme;
interface Theme {
  scheme: Scheme;
  pref: ThemePref;
  setPref: (p: ThemePref) => void;
}
const Ctx = createContext<Theme>({ scheme: 'light', pref: 'system', setPref: () => undefined });

/** Call in every component that reads `color.*`, so it repaints when the scheme changes. */
export const useTheme = () => useContext(Ctx);

const VARS = { light: vars(cssVars('light')), dark: vars(cssVars('dark')) };

/** Follows the phone's dark mode by itself; the sun and moon switch overrides it. Nothing remounts, so typed text survives. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const phone = useColorScheme();
  const [pref, setPrefState] = useState<ThemePref | null>(null);
  useEffect(() => {
    AsyncStorage.getItem('theme')
      .then((v) => setPrefState(v === 'light' || v === 'dark' ? v : 'system'))
      .catch(() => setPrefState('system'));
  }, []);
  const setPref = useCallback((p: ThemePref) => {
    setPrefState(p);
    void AsyncStorage.setItem('theme', p).catch(() => undefined);
  }, []);
  const scheme: Scheme = pref === 'light' || pref === 'dark' ? pref : phone === 'dark' ? 'dark' : 'light';
  setScheme(scheme);
  const value = useMemo(() => ({ scheme, pref: pref ?? 'system', setPref }), [scheme, pref, setPref]);
  if (pref === null) return null;
  return (
    <Ctx.Provider value={value}>
      <View style={[{ flex: 1 }, VARS[scheme]]}>{children}</View>
    </Ctx.Provider>
  );
}
