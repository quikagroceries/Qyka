import { Children, useContext, type ReactNode } from 'react';
import { Text as RNText, useWindowDimensions, type TextProps } from 'react-native';

import { LanguageNow, translate, type LanguageCode } from '@/lib/i18n';

const HAS_FONT = /(^|\s)font-(body|normal|medium|semibold|bold|extrabold|display)(\s|$)/;

/**
 * How far text may grow with the phone's text-size setting (iOS Larger Text, Android Font size). Body text grows the
 * most, so people who need big text get it; headlines and the small fixed bars (tabs, header, step dots) stop sooner,
 * or a single headline word would fill the screen. Without a limit, the biggest setting makes text about 3x.
 */
export const TEXT_GROWTH = { body: 1.7, title: 1.4, headline: 1.2, bar: 1.25 } as const;

const SIZES: Record<string, number> = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 30, '4xl': 36, '5xl': 48 };
const SIZE_CLASS = /(?:^|\s)text-(xs|sm|base|lg|xl|2xl|3xl|4xl|5xl|\[(\d+)px\])(?=\s|$)/;

/** True when the phone's text size is set well above normal: side-by-side label/value rows should stack instead. */
export function useBigText(): boolean {
  return useWindowDimensions().fontScale >= 1.3;
}

/** The growth limit for text of this class: by its size, so headlines grow less than body text. */
export function growthFor(className: string): number {
  const m = SIZE_CLASS.exec(className);
  const size = m ? (m[2] ? Number(m[2]) : SIZES[m[1]]) : 16;
  return size >= 24 ? TEXT_GROWTH.headline : size >= 20 ? TEXT_GROWTH.title : TEXT_GROWTH.body;
}

/** Translates the words in `children`. All-text children are joined first, so "Hi, " + name matches one line. */
function translated(children: ReactNode, lang: LanguageCode): ReactNode {
  if (lang === 'en' || children == null) return children;
  const parts = Children.toArray(children);
  if (parts.every((p) => typeof p === 'string' || typeof p === 'number')) return translate(parts.join(''), lang);
  return parts.map((p) => (typeof p === 'string' ? translate(p, lang) : p));
}

/**
 * Text that defaults to the web's body font (DM Sans), in the chosen language. React Native doesn't inherit fonts, so
 * without this every un-weighted label would fall back to the system font. A weight class (font-bold...) picks its own.
 * The words are looked up in Pidgin when that's the language (lib/i18n.ts); nested Text translates itself.
 */
export function Text({ className, children, ...props }: TextProps & { className?: string }) {
  const lang = useContext(LanguageNow);
  const cls = className ?? '';
  return (
    <RNText maxFontSizeMultiplier={growthFor(cls)} {...props} className={HAS_FONT.test(cls) ? cls : `font-body ${cls}`.trim()}>
      {translated(children, lang)}
    </RNText>
  );
}

