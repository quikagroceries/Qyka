/**
 * Store listings for the two apps. Empty until each app is published: the website then shows "Coming soon" and the
 * launch-list form instead of a download link. Set them in the environment (Render / .env.local) when the apps go live.
 */
export type AppKey = "qyka" | "hub";
export type Platform = "android" | "ios";

export const APP_LINKS: Record<AppKey, Record<Platform, string>> = {
  qyka: {
    android: process.env.NEXT_PUBLIC_QYKA_PLAY_URL || "",
    ios: process.env.NEXT_PUBLIC_QYKA_APPSTORE_URL || "",
  },
  hub: {
    android: process.env.NEXT_PUBLIC_HUB_PLAY_URL || "",
    ios: process.env.NEXT_PUBLIC_HUB_APPSTORE_URL || "",
  },
};

export const isLive = (app: AppKey) => !!(APP_LINKS[app].android || APP_LINKS[app].ios);
