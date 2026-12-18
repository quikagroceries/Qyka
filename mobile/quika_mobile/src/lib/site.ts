/**
 * The Qyka website's address, as shown to people (no "https://"). In ONE place because it's changing: set
 * EXPO_PUBLIC_WEBSITE in eas.json / .env to switch it without touching screens.
 */
export const WEBSITE = (process.env.EXPO_PUBLIC_WEBSITE || 'qykagroceries.com').replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Where market vendors sign in to keep their prices (the website's /vendor page). */
export const VENDOR_PAGE = `${WEBSITE}/vendor`;

/** Qyka's WhatsApp support number, as shown to people and in wa.me form (no + or spaces). */
export const WHATSAPP_DISPLAY = '+234 907 929 2647';
export const WHATSAPP = '2349079292647';
