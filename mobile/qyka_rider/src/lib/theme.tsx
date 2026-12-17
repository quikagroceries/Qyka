import * as SecureStore from 'expo-secure-store';
import { vars } from 'nativewind';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, useColorScheme, View } from 'react-native';

import { DARK, EVENING, hex, LIGHT, MORNING, TOKENS, triplet, type Palette, type Token } from '@/lib/palettes';

// How the app looks. "system" follows the phone's light/dark setting (the default). "adaptive" follows the day like a
// market does: fresh in the morning, clear by day (best in bright sun), golden in the evening, fully dark at night, and
// eases between them over 20 minutes instead of switching. A rider or agent on a live job stays on the clear daytime look
// in adaptive mode (see useDaylightWhileMounted), because they read their phone outdoors.

export type ThemeMode = 'system' | 'light' | 'dark' | 'adaptive';
export type Phase = 'morning' | 'day' | 'evening' | 'night';
export type Scheme = 'light' | 'dark';

export const THEME_MODES: { mode: ThemeMode; title: string; description: string }[] = [
  { mode: 'system', title: 'System', description: "Follows your phone's light or dark setting" },
  { mode: 'light', title: 'Light', description: 'Cream and white, always' },
  { mode: 'dark', title: 'Dark', description: 'Easy on the eyes, always' },
  { mode: 'adaptive', title: 'Adaptive', description: 'Changes with the time of day, dark at night' },
];

const KEY = 'qyka_theme';
const BLEND_MIN = 20;

// When each look starts (minutes after midnight), in order.
const STOPS: { at: number; palette: Palette; phase: Phase }[] = [
  { at: 5 * 60, palette: MORNING, phase: 'morning' },
  { at: 10 * 60, palette: LIGHT, phase: 'day' },
  { at: 16 * 60, palette: EVENING, phase: 'evening' },
  { at: 19 * 60, palette: DARK, phase: 'night' },
];

const mix = (a: Palette, b: Palette, f: number): Palette =>
  Object.fromEntries(TOKENS.map((t) => [t, a[t].map((v, i) => Math.round(v + (b[t][i] - v) * f)) as [number, number, number]])) as Palette;

/** The adaptive look at `minutes` past midnight: the current stop's palette, blended across each 20-minute change. */
export function adaptiveAt(minutes: number): { palette: Palette; phase: Phase } {
  const n = STOPS.length;
  // The stop in force: the last one at or before now (wrapping round midnight).
  let i = n - 1;
  for (let k = 0; k < n; k++) if (minutes >= STOPS[k].at) i = k;
  const next = STOPS[(i + 1) % n];
  const prev = STOPS[(i - 1 + n) % n];
  const cur = STOPS[i];
  const dist = (a: number, b: number) => ((a - b) % 1440 + 1440) % 1440;
  const sinceStart = dist(minutes, cur.at);
  const untilNext = dist(next.at, minutes);
  if (sinceStart < BLEND_MIN / 2) return { palette: mix(prev.palette, cur.palette, 0.5 + sinceStart / BLEND_MIN), phase: cur.phase };
  if (untilNext < BLEND_MIN / 2) return { palette: mix(cur.palette, next.palette, 0.5 - untilNext / BLEND_MIN), phase: cur.phase };
  return { palette: cur.palette, phase: cur.phase };
}

const isDarkPalette = (p: Palette) => {
  const [r, g, b] = p.canvas;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 110;
};

type Ctx = {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  /** Whether the screen is light or dark right now (status bar, illustrations, icon colours). */
  scheme: Scheme;
  /** The time-of-day look in adaptive mode; the matching one otherwise. */
  phase: Phase;
  /** The current colours as hex, for places that can't use a class name (icons, native options). */
  colors: Record<Token, string>;
  holdDaylight: (on: boolean) => void;
};

const ThemeContext = createContext<Ctx | null>(null);

const minutesNow = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [minutes, setMinutes] = useState(minutesNow);
  const [daylightHolds, setDaylightHolds] = useState(0);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((v) => {
        if (v === 'system' || v === 'light' || v === 'dark' || v === 'adaptive') setModeState(v);
      })
      .catch(() => undefined);
  }, []);

  // Adaptive moves with the clock: once a minute, and straight away when the app comes back to the front.
  useEffect(() => {
    if (mode !== 'adaptive') return;
    const tick = () => setMinutes(minutesNow());
    const timer = setInterval(tick, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && tick());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [mode]);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    void SecureStore.setItemAsync(KEY, m).catch(() => undefined);
  }, []);

  const holdDaylight = useCallback((on: boolean) => setDaylightHolds((n) => Math.max(0, n + (on ? 1 : -1))), []);

  const { palette, phase } = useMemo((): { palette: Palette; phase: Phase } => {
    if (mode === 'light') return { palette: LIGHT, phase: 'day' };
    if (mode === 'dark') return { palette: DARK, phase: 'night' };
    if (mode === 'system') return system === 'dark' ? { palette: DARK, phase: 'night' } : { palette: LIGHT, phase: 'day' };
    if (daylightHolds > 0) return { palette: LIGHT, phase: 'day' };
    return adaptiveAt(minutes);
  }, [mode, system, minutes, daylightHolds]);

  const value = useMemo<Ctx>(
    () => ({
      mode,
      setMode,
      scheme: isDarkPalette(palette) ? 'dark' : 'light',
      phase,
      colors: Object.fromEntries(TOKENS.map((t) => [t, hex(palette[t])])) as Record<Token, string>,
      holdDaylight,
    }),
    [mode, setMode, palette, phase, holdDaylight],
  );
  const cssVars = useMemo(() => vars(Object.fromEntries(TOKENS.map((t) => [`--${t}`, triplet(palette[t])]))), [palette]);

  return (
    <ThemeContext.Provider value={value}>
      <View style={[{ flex: 1, backgroundColor: value.colors.canvas }, cssVars]}>{children}</View>
    </ThemeContext.Provider>
  );
}

export function useTheme(): Ctx {
  const c = useContext(ThemeContext);
  if (!c) throw new Error('useTheme must be used inside ThemeProvider');
  return c;
}

/** The current colours as hex, for icons and native options that can't take a class name. */
export const useColors = () => useTheme().colors;

/** While the calling screen is open (a live job), adaptive mode keeps the clear daytime look. */
export function useDaylightWhileMounted(active = true) {
  const { holdDaylight } = useTheme();
  useEffect(() => {
    if (!active) return;
    holdDaylight(true);
    return () => holdDaylight(false);
  }, [active, holdDaylight]);
}
