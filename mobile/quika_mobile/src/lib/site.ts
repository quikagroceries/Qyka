/**
 * The Qyka website's address, as shown to people (no "https://"). In ONE place because it's changing: set
 * EXPO_PUBLIC_WEBSITE in eas.json / .env to switch it without touching screens.
 */
export const WEBSITE = (process.env.EXPO_PUBLIC_WEBSITE || 'quikagroceries.com').replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Where market vendors sign in to keep their prices (the website's /vendor page). */
export const VENDOR_PAGE = `${WEBSITE}/vendor`;
