import * as Location from 'expo-location';

/**
 * Where the phone is right now, as accurately as it can tell, for pinning a stall while standing at it. Waits up to
 * 20 s for a good fix (cheap phones need time). `mocked`: Android says a location-changing app supplied it (the
 * server refuses those). A clear error when location is off or unavailable.
 */
export async function pinHere(): Promise<{ latitude: number; longitude: number; accuracy_m: number; mocked: boolean }> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) throw new Error('Allow location for Qyka Hub to pin a stall.');
  const fix = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest }),
    new Promise<null>((r) => setTimeout(() => r(null), 20000)),
  ]).catch(() => null);
  if (!fix) throw new Error("Couldn't get your location. Turn on location (GPS) and try again in a more open spot.");
  return {
    latitude: fix.coords.latitude,
    longitude: fix.coords.longitude,
    accuracy_m: Math.round(fix.coords.accuracy ?? 100),
    mocked: fix.mocked === true,
  };
}
