import { createContext, useCallback, useContext } from 'react';

import { PIDGIN, PIDGIN_PATTERNS } from '@/lib/pidgin';

export type LanguageCode = 'en' | 'pcm';

// The app is written in English; Pidgin is looked up from the English text itself (lib/pidgin.ts), so a screen needs no
// translation keys. The shared Text component, the text boxes and the dialogs all pass their words through `translate`.
// Anything missing a Pidgin line simply stays in English (and is listed in development, see `missingPidgin`).

/** The language the screens draw in. Set by LanguageProvider; read by Text, Field and friends. */
export const LanguageNow = createContext<LanguageCode>('en');

const EXACT = new Map<string, string>(Object.entries(PIDGIN));

// Lines with changing parts ("We sent a code to {}"): {} stands for any text, {0} {1}... for the n-th one (to reorder).
const PATTERNS = PIDGIN_PATTERNS.map(([en, pcm]) => {
  const source = en.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d*\}/g, '([\\s\\S]+?)');
  return { re: new RegExp(`^${source}$`), pcm };
});

const missing = new Set<string>();
/** Development: English lines shown while in Pidgin that have no translation yet. */
export const missingPidgin = (): string[] => [...missing].sort();

function fill(template: string, parts: string[]): string {
  let i = 0;
  return template.replace(/\{(\d*)\}/g, (_, n: string) => parts[n === '' ? i++ : Number(n)] ?? '');
}

/** `text` in `lang`, keeping any spaces around it. Unknown text comes back unchanged. */
export function translate(text: string, lang: LanguageCode, quiet = false): string {
  if (lang !== 'pcm' || !text) return text;
  const core = text.trim();
  if (!core || !/[A-Za-z]/.test(core)) return text;
  const lead = text.slice(0, text.indexOf(core));
  const trail = text.slice(text.indexOf(core) + core.length);
  const hit = EXACT.get(core);
  if (hit !== undefined) return lead + hit + trail;
  for (const p of PATTERNS) {
    const m = p.re.exec(core);
    // The changing parts (a name, an amount) are translated too when they're words we know, but never listed as missing.
    if (m) return lead + fill(p.pcm, m.slice(1).map((part) => translate(part, lang, true))) + trail;
  }
  if (__DEV__ && !quiet) missing.add(core);
  return text;
}

/** For words that don't go through Text (placeholders, accessibility labels, alerts built in code). */
export function useT(): (text: string) => string {
  const lang = useContext(LanguageNow);
  return useCallback((text: string) => translate(text, lang), [lang]);
}
