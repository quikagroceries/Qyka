import Constants from 'expo-constants';
import * as Device from 'expo-device';

/** What shows in the "signed-in devices" list: the phone and the app version, e.g. "iPhone 13 · Qyka 1.0.0". No identifiers. */
export const deviceLabel = (): string => `${Device.modelName || Device.osName || 'Phone'} · Qyka ${Constants.expoConfig?.version ?? ''}`.trim();
