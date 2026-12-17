import * as WebBrowser from 'expo-web-browser';

import { Text } from '@/components/Text';
import { WEBSITE } from '@/lib/site';

/** Opens one of the website's legal pages (terms, privacy, ndpr) in the in-app browser. */
export const openLegal = (page: 'terms' | 'privacy' | 'ndpr') => void WebBrowser.openBrowserAsync(`https://${WEBSITE}/legal/${page}`);

/** "By continuing you agree to Qyka's Terms and Privacy Policy." with both names tappable. */
export default function LegalNote({ className = '' }: { className?: string }) {
  return (
    <Text className={`text-center text-xs leading-5 text-faint ${className}`.trim()}>
      {"By continuing you agree to Qyka's "}
      <Text accessibilityRole="link" onPress={() => openLegal('terms')} className="text-xs font-semibold text-brand-orange-dark underline">
        Terms
      </Text>
      {' and '}
      <Text accessibilityRole="link" onPress={() => openLegal('privacy')} className="text-xs font-semibold text-brand-orange-dark underline">
        Privacy Policy
      </Text>
      .
    </Text>
  );
}
