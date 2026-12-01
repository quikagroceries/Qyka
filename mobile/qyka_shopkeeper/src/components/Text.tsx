import { Children, useContext, type ReactNode } from 'react';
import { Text as RNText, type TextProps } from 'react-native';

import { LanguageNow, translate, type LanguageCode } from '@/lib/i18n';

const HAS_FONT = /(^|\s)font-(body|normal|medium|semibold|bold|extrabold|display)(\s|$)/;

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
    <RNText {...props} className={HAS_FONT.test(cls) ? cls : `font-body ${cls}`.trim()}>
      {translated(children, lang)}
    </RNText>
  );
}

