import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import MapView, { Marker, Polygon } from 'react-native-maps';

import { Text } from '@/components/Text';
import { Button } from '@/components/ui';
import type { AgentStall } from '@/lib/api';

type LatLng = { latitude: number; longitude: number };

// The market as a map, swapped in for the shopping list on the agent's order screen: its walked edges, where the
// agent is, and the registered stalls as pins (confirmed ones can be paid; grey ones are waiting for the hub).
// Stalls from the last "Who sells it?" search stand out. Tap a pin to pay that stall or get walking directions.

const ORANGE = '#EE9A5A';
const GREEN = '#5B7F3A';
const GREY = '#9A9A9A';

/** Google Maps walking directions to a spot (opens the Maps app when it's installed). */
export const walkTo = (p: LatLng) =>
  Linking.openURL(`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${p.latitude},${p.longitude}`);

function frame(points: LatLng[]) {
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const pad = 0.0015; // ~150 m round the edge, so pins at the edge aren't cut off
  return {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.004, Math.max(...lats) - Math.min(...lats) + pad),
    longitudeDelta: Math.max(0.004, Math.max(...lngs) - Math.min(...lngs) + pad),
  };
}

export default function MarketMap({
  edges,
  stalls,
  market,
  highlight,
  selectedId,
  focusId,
  onPay,
}: {
  edges: LatLng[][];
  stalls: AgentStall[];
  /** The market's own point, for when nothing else has a location yet. */
  market?: LatLng;
  /** Stalls from the last search. */
  highlight: string[];
  selectedId: string | null;
  /** Centre on this stall (set when the agent taps "Show on map" on a search result). */
  focusId: string | null;
  onPay: (stall: AgentStall) => void;
}) {
  const map = useRef<MapView>(null);
  const placed = useMemo(() => stalls.filter((s) => s.latitude != null && s.longitude != null && s.status !== 'rejected'), [stalls]);
  // The stall whose card is open: the one tapped, or (after "Show on map") the one centred on. Tapping
  // remembers which focus it was made under, so a new "Show on map" opens its stall instead.
  const [picked, setPicked] = useState<{ id: string | null; under: string | null }>({ id: null, under: null });
  const openId = picked.under === focusId ? picked.id : focusId;
  const open = placed.find((x) => x.id === openId) ?? null;

  const start = useMemo(() => {
    const pts: LatLng[] = [...edges.flat(), ...placed.map((s) => ({ latitude: s.latitude!, longitude: s.longitude! }))];
    if (pts.length === 0 && market) pts.push(market);
    return pts.length ? frame(pts) : undefined;
  }, [edges, placed, market]);

  useEffect(() => {
    const s = placed.find((x) => x.id === focusId);
    if (!s) return;
    map.current?.animateToRegion({ latitude: s.latitude!, longitude: s.longitude!, latitudeDelta: 0.0025, longitudeDelta: 0.0025 }, 400);
  }, [focusId, placed]);

  if (!start) {
    return (
      <View className="items-center gap-2 rounded-3xl bg-surface p-6">
        <Text className="text-center text-sm text-muted">No map for this market yet: its edges haven&apos;t been walked and no stall has a location.</Text>
      </View>
    );
  }

  return (
    <View className="gap-3">
      <View className="h-[420px] overflow-hidden rounded-3xl">
        <MapView ref={map} style={{ flex: 1 }} initialRegion={start} showsUserLocation showsMyLocationButton toolbarEnabled={false} onPress={() => setPicked({ id: null, under: focusId })}>
          {edges.map((piece, i) => (
            <Polygon key={i} coordinates={piece} strokeColor={ORANGE} fillColor="rgba(238,154,90,0.12)" strokeWidth={2} />
          ))}
          {placed.map((s) => {
            const hit = highlight.includes(s.id);
            const colour = s.status !== 'confirmed' ? GREY : hit || s.id === selectedId ? GREEN : ORANGE;
            return (
              <Marker
                key={s.id}
                coordinate={{ latitude: s.latitude!, longitude: s.longitude! }}
                pinColor={colour}
                zIndex={hit ? 2 : 1}
                onPress={(e) => {
                  e.stopPropagation();
                  setPicked({ id: s.id, under: focusId });
                }}
              />
            );
          })}
        </MapView>
      </View>

      {open ? (
        <View className="gap-2 rounded-3xl bg-surface p-4 ios:shadow-sm">
          <Text className="text-base font-bold text-ink">
            {open.name}
            {open.id === selectedId ? ' ✓' : ''}
          </Text>
          {open.stall_description ? <Text className="text-sm text-muted">{open.stall_description}</Text> : null}
          {open.status !== 'confirmed' ? <Text className="text-sm text-muted">Waiting for the hub to confirm it: it can&apos;t be paid yet.</Text> : null}
          <View className="flex-row gap-2">
            {open.status === 'confirmed' ? <Button label={open.id === selectedId ? 'Selected' : 'Pay this stall'} className="flex-1" disabled={open.id === selectedId} onPress={() => onPay(open)} /> : null}
            <Button label="Directions" variant="outline" className="flex-1" onPress={() => void walkTo({ latitude: open.latitude!, longitude: open.longitude! })} />
          </View>
        </View>
      ) : (
        <Text className="text-center text-xs text-muted">Orange: can be paid · Green: matches your search · Grey: waiting for the hub. Tap a pin.</Text>
      )}
    </View>
  );
}
