import { Linking } from 'react-native';

import { WHATSAPP } from '@/lib/site';

/**
 * Opens a WhatsApp chat with Qyka support, with `text` typed in ready to send. wa.me opens the WhatsApp app when it's
 * installed, and WhatsApp's website otherwise, so it works for everyone.
 */
export function openWhatsApp(text?: string) {
  void Linking.openURL(`https://wa.me/${WHATSAPP}${text ? `?text=${encodeURIComponent(text)}` : ''}`);
}
