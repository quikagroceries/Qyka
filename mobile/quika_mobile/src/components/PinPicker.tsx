import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';
import Svg, { Circle, Path } from 'react-native-svg';

import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import { api } from '@/lib/api';

type Pin = { latitude: number; longitude: number };

// Where the map opens when there is nothing better: central Lagos.
const LAGOS: Pin = { latitude: 6.5244, longitude: 3.3792 };
const PIN_H = 44;

/** Where the person is right now, or null (no permission, no signal, took too long). */
export async function currentPosition(): Promise<Pin | null> {
  try {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((r) => setTimeout(() => r(null), 8000)),
    ]);
    return fix ? { latitude: fix.coords.latitude, longitude: fix.coords.longitude } : null;
  } catch {
    return null;
  }
}

/**
 * Full-screen map for fixing exactly where to deliver. The pin stays in the middle of the screen and you move the MAP under it
 * (the way ride and delivery apps do), which is steadier than dragging a marker with a finger over it. The address for the spot
 * is looked up as you stop moving, and "My location" jumps to where you are. Nigerian addresses are often vague, so this is what
 * makes the pin trustworthy.
 */
function PickerBody({ start, near, onConfirm, onClose }: { start: Pin | null; near: Pin | null; onConfirm: (pin: Pin, address: string | null) => void; onClose: () => void }) {
  const map = useRef<MapView>(null);
  const first = start ?? near ?? LAGOS;
  const [pin, setPin] = useState<Pin>(first);
  const [address, setAddress] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const [locating, setLocating] = useState(false);
  const [moving, setMoving] = useState(false);
  const [note, setNote] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Look the address up once the map has been still for a moment (not on every frame of a drag).
  const settle = (r: Region) => {
    const next = { latitude: r.latitude, longitude: r.longitude };
    setPin(next);
    setMoving(false);
    if (timer.current) clearTimeout(timer.current);
    setLooking(true);
    timer.current = setTimeout(async () => {
      try {
        const found = await api.reversePlace(next.latitude, next.longitude);
        setAddress(found.address);
      } catch {
        setAddress(null);
      } finally {
        setLooking(false);
      }
    }, 450);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const locate = async () => {
    setLocating(true);
    setNote('');
    const here = await currentPosition();
    setLocating(false);
    if (!here) return setNote('We couldn’t get your location. Allow location for Qyka, or move the map by hand.');
    map.current?.animateToRegion({ ...here, latitudeDelta: 0.004, longitudeDelta: 0.004 }, 400);
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-5 py-3">
        <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close" className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
          <Text className="text-xl text-ink">✕</Text>
        </Pressable>
        <Text className="text-base font-extrabold text-ink">Move the map to your door</Text>
        <View className="h-11 w-11" />
      </View>

      <View className="flex-1">
        <MapView
          ref={map}
          style={{ flex: 1 }}
          initialRegion={{ ...first, latitudeDelta: start ? 0.004 : 0.05, longitudeDelta: start ? 0.004 : 0.05 }}
          onRegionChange={() => setMoving(true)}
          onRegionChangeComplete={settle}
          showsUserLocation
          showsMyLocationButton={false}
          toolbarEnabled={false}
        />
        {/* The pin: fixed at the centre, its tip on the exact spot, lifting a little while the map moves. */}
        <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
          <View style={{ marginBottom: PIN_H + (moving ? 10 : 0) }}>
            <Svg width={34} height={PIN_H} viewBox="0 0 34 44">
              <Path d="M17 43C17 43 3 27.5 3 16.5C3 8.5 9.3 2 17 2C24.7 2 31 8.5 31 16.5C31 27.5 17 43 17 43Z" fill="#EE9A5A" stroke="#1A1A1A" strokeWidth={2} />
              <Circle cx={17} cy={16.5} r={5.5} fill="#1A1A1A" />
            </Svg>
          </View>
        </View>
        <Pressable
          onPress={locate}
          disabled={locating}
          accessibilityRole="button"
          accessibilityLabel="Go to my location"
          className="absolute bottom-4 right-4 h-12 w-12 items-center justify-center rounded-full border border-line bg-surface active:bg-sunken">
          {locating ? (
            <ActivityIndicator color="#D9702F" />
          ) : (
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#D9702F" strokeWidth={2} strokeLinecap="round">
              <Circle cx={12} cy={12} r={3.5} />
              <Path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
              <Circle cx={12} cy={12} r={8} />
            </Svg>
          )}
        </Pressable>
      </View>

      <View className="gap-2 px-5 pb-4 pt-3">
        <View className="min-h-[44px] justify-center rounded-2xl bg-surface px-4 py-2.5">
          <Text className="text-xs font-bold uppercase tracking-wide text-faint">Delivering to</Text>
          <Text className="text-sm font-semibold text-ink" numberOfLines={2}>
            {moving || looking ? 'Finding the address…' : address ?? 'This spot on the map (add a landmark so the rider can find you)'}
          </Text>
        </View>
        {note ? <Text className="text-center text-xs text-amber-700">{note}</Text> : null}
        <Button label="Use this spot" onPress={() => onConfirm(pin, address)} disabled={moving} />
      </View>
    </SafeAreaView>
  );
}

export default function PinPicker({ visible, start, near = null, onConfirm, onClose }: { visible: boolean; start: Pin | null; near?: Pin | null; onConfirm: (pin: Pin, address: string | null) => void; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      {/* Mounted only while open, so each opening starts fresh from the current pin. */}
      {visible ? <PickerBody start={start} near={near} onConfirm={onConfirm} onClose={onClose} /> : null}
    </Modal>
  );
}
