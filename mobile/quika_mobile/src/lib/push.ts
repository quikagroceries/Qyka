import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

import { api } from '@/lib/api';

// Push notifications. Expo relays them: Firebase Cloud Messaging on Android, Apple's service on iPhone (the Firebase and
// Apple credentials live in the EAS project). The server sends every in-app notification to the phones registered here.
//
// Only in a real build (development, preview or store) on a real phone with an EAS project id: Expo Go dropped push on
// Android in SDK 53, and simulators can't receive them. expo-notifications is loaded lazily for the same reason (merely
// importing it in Expo Go shows an error), so nothing here runs there.

type NotificationsModule = typeof import('expo-notifications');

const APP = 'qyka' as const;

export const pushAvailable = (): boolean =>
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient && Device.isDevice && !!projectId();

function projectId(): string | undefined {
  return (Constants.expoConfig?.extra?.eas?.projectId as string | undefined) ?? Constants.easConfig?.projectId;
}

let module_: NotificationsModule | null = null;
export function notifications(): NotificationsModule | null {
  if (!pushAvailable()) return null;
  if (!module_) {
    // Loaded here, not imported at the top: importing it in Expo Go shows an error (see above).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    module_ = require('expo-notifications') as NotificationsModule;
    // A notification arriving while the app is open still shows as a banner, except an incoming call: the call
    // screen itself comes up instead (see CallHost).
    module_.setNotificationHandler({
      handleNotification: async (n) => {
        const call = n.request.content.data?.kind === 'call';
        return { shouldShowBanner: !call, shouldShowList: !call, shouldPlaySound: !call, shouldSetBadge: false };
      },
    });
  }
  return module_;
}

let registered: string | null = null;

/** After sign-in (and on start, signed in): asks permission once, then tells the server where to push. Never throws. */
export async function registerForPush(): Promise<void> {
  const N = notifications();
  const id = projectId();
  if (!N || !id) return;
  try {
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('default', { name: 'Orders and updates', importance: N.AndroidImportance.HIGH, lightColor: '#EE9A5A' });
      // Incoming calls: as loud and visible as Android allows, so a call rings through on the lock screen.
      await N.setNotificationChannelAsync('calls', {
        name: 'Calls',
        importance: N.AndroidImportance.MAX,
        vibrationPattern: [0, 900, 1100, 900],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
        lightColor: '#EE9A5A',
      });
      // Incoming calls that ring: the same, with a 30-second ringtone, so a locked phone keeps ringing (Android plays
      // the whole sound). A new channel because Android never changes an existing channel's sound; 'calls' stays for
      // older versions of the app.
      await N.setNotificationChannelAsync('calls_ring', {
        name: 'Incoming calls',
        importance: N.AndroidImportance.MAX,
        sound: 'ringtone.wav',
        vibrationPattern: [0, 900, 1100, 900, 1100, 900, 1100, 900],
        lockscreenVisibility: N.AndroidNotificationVisibility.PUBLIC,
        lightColor: '#EE9A5A',
      });
    }
    // Answer and Decline buttons on an incoming call's notification (the server sends calls with this category).
    // Both open the app: answering needs the call screen, and declining tells the server straight away.
    await N.setNotificationCategoryAsync('call', [
      { identifier: 'answer', buttonTitle: 'Answer', options: { opensAppToForeground: true } },
      { identifier: 'decline', buttonTitle: 'Decline', options: { opensAppToForeground: true } },
    ]);
    let { status } = await N.getPermissionsAsync();
    if (status !== 'granted') status = (await N.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const { data } = await N.getExpoPushTokenAsync({ projectId: id });
    await api.registerPushToken({ token: data, app: APP, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    registered = data;
  } catch (e) {
    if (__DEV__) console.warn('[push] could not register:', e);
  }
}

/** On sign-out: this phone stops getting that person's notifications. Never throws. */
export async function unregisterForPush(): Promise<void> {
  const token = registered;
  registered = null;
  if (token) await api.removePushToken(token).catch(() => undefined);
}

/**
 * An incoming call's notification keeps ringing (its 30-second ringtone) until it's taken away: called once the call
 * is answered, turned down or over. Never throws.
 */
export async function dismissCallNotifications(): Promise<void> {
  const N = notifications();
  if (!N) return;
  try {
    const shown = await N.getPresentedNotificationsAsync();
    await Promise.all(
      shown
        .filter((n) => n.request.content.data?.kind === 'call')
        .map((n) => N.dismissNotificationAsync(n.request.identifier)),
    );
  } catch {
    /* nothing to take away */
  }
}
