import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { LanguageNow, type LanguageCode } from '@/lib/i18n';

export type { LanguageCode };

export const LANGUAGES: { code: LanguageCode; native: string; description: string }[] = [
  { code: 'en', native: 'English', description: 'Use Qyka in English' },
  { code: 'pcm', native: 'Pidgin', description: 'Use Qyka in Pidgin' },
];

const KEY = 'qyka_language';

// The chosen language, remembered on this phone. Every screen follows it: Text, text boxes and dialogs translate through
// lib/i18n.ts (Pidgin lines in lib/pidgin.ts).
type Ctx = { language: LanguageCode; chosen: boolean; choose: (code: LanguageCode) => void };

const LanguageContext = createContext<Ctx | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [chosen, setChosen] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((v) => {
        if (v === 'en' || v === 'pcm') {
          setLanguage(v);
          setChosen(true);
        }
      })
      .catch(() => undefined);
  }, []);

  const choose = useCallback((code: LanguageCode) => {
    setLanguage(code);
    setChosen(true);
    void SecureStore.setItemAsync(KEY, code).catch(() => undefined);
  }, []);
  const value = useMemo(() => ({ language, chosen, choose }), [language, chosen, choose]);
  return (
    <LanguageContext.Provider value={value}>
      <LanguageNow.Provider value={language}>{children}</LanguageNow.Provider>
    </LanguageContext.Provider>
  );
}

export function useLanguage(): Ctx {
  const c = useContext(LanguageContext);
  if (!c) throw new Error('useLanguage must be used inside LanguageProvider');
  return c;
}
