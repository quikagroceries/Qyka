import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { useEffect } from 'react';

import { api } from '@/lib/api';

const EVERY_MS = 60_000;
// While delivering: often enough for the customer's map to look live (Uber/Bolt send every few seconds too).
const DELIVERY_EVERY_MS = 4_000;
const DELIVERY_TASK = 'qyka-delivery-location';

const send = (pos: Location.LocationObject) =>
  api
    .reportLocation({
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      // Only meaningful when moving; a standing phone reports -1 or a random direction.
      heading: pos.coords.speed != null && pos.coords.speed > 1 && pos.coords.heading != null && pos.coords.heading >= 0 ? pos.coords.heading : null,
    })
    .catch(() => undefined);

// Runs with the app in the background (the rider is in Google Maps, or the screen is off). It must be defined when
// the app starts, which is why the root layout imports this file.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(DELIVERY_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  await send(data.locations[data.locations.length - 1]);
});

/**
 * While `active` (a rider with a claimed job waiting at the hub, an agent working an order), sends where they are about
 * once a minute so Qyka can see the route if something goes wrong. Only while the app is open on that job, and only if
 * location is already allowed (the app asks for it for proof photos); the server also refuses to keep anything when
 * there's no live job.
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
            void send(pos);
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

/**
 * While a rider is out delivering: sends their position every few seconds for the customer's live map, and keeps
 * doing so with Qyka in the background (Google Maps open, screen off). Android shows a "sharing your location"
 * notification meanwhile. It needs location "All the time"; if the rider only allows "While using the app", it still
 * sends every few seconds, but only while Qyka is on screen. Stops the moment the delivery ends.
 */
export function useDeliveryLocation(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let background = false;
    let sub: Location.LocationSubscription | null = null;
    (async () => {
      try {
        const fg = await Location.requestForegroundPermissionsAsync();
        if (!fg.granted || stopped) return;
        const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
        if (stopped) return;
        if (bg?.granted) {
          await Location.startLocationUpdatesAsync(DELIVERY_TASK, {
            accuracy: Location.Accuracy.High,
            timeInterval: DELIVERY_EVERY_MS,
            distanceInterval: 5,
            pausesUpdatesAutomatically: false,
            activityType: Location.ActivityType.OtherNavigation,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: 'Delivering a Qyka order',
              notificationBody: 'Sharing your location with the customer until you hand it over.',
              notificationColor: '#EE9A5A',
            },
          });
          background = true;
          if (stopped) void Location.stopLocationUpdatesAsync(DELIVERY_TASK).catch(() => undefined);
          return;
        }
        // "While using the app" only: live while Qyka is open.
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.High, timeInterval: DELIVERY_EVERY_MS, distanceInterval: 5 },
          (pos) => void send(pos),
        );
        if (stopped) sub.remove();
      } catch {
        // No location (simulator, switched off): nothing to send.
      }
    })();
    return () => {
      stopped = true;
      sub?.remove();
      if (background) void Location.stopLocationUpdatesAsync(DELIVERY_TASK).catch(() => undefined);
    };
  }, [active]);
}
