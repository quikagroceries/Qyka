import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

/*
 * Android only: an incoming call opens the app over the lock screen (see android/.../CallNotificationsService.kt).
 * Missing on iPhone and in builds made before this module, so every call here is safe to make anywhere.
 */
type QykaCallsModule = { leaveLockScreen(): void };

const native = Platform.OS === 'android' ? requireOptionalNativeModule<QykaCallsModule>('QykaCalls') : null;

/** The call is over, or there was none: a locked phone goes back to its lock screen. */
export function leaveLockScreen(): void {
  native?.leaveLockScreen();
}
