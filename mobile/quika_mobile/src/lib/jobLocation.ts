import * as Location from 'expo-location';
import { useEffect } from 'react';

import { api } from '@/lib/api';

const EVERY_MS = 60_000;

/**
 * While `active` (a rider with a claimed delivery, an agent working an order), sends where they are about once a minute so
 * Qyka can see the route if something goes wrong. Only while the app is open on that job, and only if location is already
 * allowed (the app asks for it for proof photos); the server also refuses to keep anything when there's no live job.
 */
export function useJobLocation(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let sub: Location.LocationSubscription | null = null;
    let last = 0;
    let stopped = false;
    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted || stopped) return;
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.Balanced, timeInterval: EVERY_MS, distanceInterval: 0 },
          (pos) => {
            const now = Date.now();
            if (now - last < EVERY_MS - 5_000) return;
            last = now;
            void api
              .reportLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy })
              .catch(() => undefined);
          },
        );
        if (stopped) sub.remove();
      } catch {
        // No location (simulator, switched off): nothing to send.
      }
    })();
    return () => {
      stopped = true;
      sub?.remove();
    };
  }, [active]);
}
