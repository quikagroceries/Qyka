import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import MapView, { AnimatedRegion, Marker, MarkerAnimated, Polyline } from 'react-native-maps';
import Svg, { Circle, Path } from 'react-native-svg';

import { Text } from '@/components/Text';
import { Button, Card } from '@/components/ui';
import { api } from '@/lib/api';
import { ago, clockTime } from '@/lib/format';
import type { Tracking } from '@/lib/types';

// The customer's live map while their order is out for delivery, Uber/Bolt style:
// - the rider's dot moves every few seconds (their phone -> our server -> here), gliding between updates;
// - the road route and arrival time come from Google with live traffic (asked by our server about every 30 s, or at
//   once if the rider leaves the route); in between, the line is trimmed behind the rider and the time counts down.

type LatLng = { latitude: number; longitude: number };

// react-native-maps' animated marker takes an AnimatedRegion and a custom view, which its types don't spell out.
const GlidingMarker = MarkerAnimated as unknown as React.ComponentType<
  Omit<React.ComponentProps<typeof Marker>, 'coordinate'> & { coordinate: AnimatedRegion }
>;

/** Google's encoded polyline -> points. */
function decode(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  while (index < encoded.length) {
    for (let which = 0; which < 2; which++) {
      let shift = 0;
      let result = 0;
      let b: number;
      do {
        b = encoded.charCodeAt(index++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta;
      else lng += delta;
    }
    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

const near = (a: LatLng, b: LatLng) => Math.hypot(a.latitude - b.latitude, (a.longitude - b.longitude) * Math.cos((a.latitude * Math.PI) / 180));

/** The route from where the rider is now: everything before the closest point on the line is behind them. */
function ahead(route: LatLng[], rider: LatLng): LatLng[] {
  if (route.length === 0) return route;
  let best = 0;
  route.forEach((p, i) => {
    if (near(p, rider) < near(route[best], rider)) best = i;
  });
  return [rider, ...route.slice(best + 1)];
}

function RiderDot({ heading }: { heading: number | null }) {
  return (
    <Svg width={40} height={40} viewBox="0 0 40 40" style={heading != null ? { transform: [{ rotate: `${heading}deg` }] } : undefined}>
      <Circle cx={20} cy={20} r={17} fill="#EE9A5A" opacity={0.25} />
      <Circle cx={20} cy={20} r={11} fill="#EE9A5A" stroke="#FFFFFF" strokeWidth={3} />
      {heading != null ? <Path d="M20 4 L25 13 L15 13 Z" fill="#D9702F" /> : null}
    </Svg>
  );
}

export default function LiveTracking({ orderId }: { orderId: string }) {
  const [t, setT] = useState<Tracking | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const map = useRef<MapView>(null);
  // The rider's dot glides from one reported spot to the next instead of jumping.
  const [riderAt] = useState(() => new AnimatedRegion({ latitude: 0, longitude: 0, latitudeDelta: 0, longitudeDelta: 0 }));
  const placed = useRef(false);
  const framed = useRef(false);

  // Ask for the rider's position as often as the server says (every few seconds) while this card is on screen.
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const next = await api.getTracking(orderId);
        if (stop) return;
        setT(next);
        timer = setTimeout(load, (next.refresh_in_s || 4) * 1000);
      } catch {
        if (!stop) timer = setTimeout(load, 8000);
      }
    };
    void load();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [orderId]);

  // The arrival time counts down between Google's answers.
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(i);
  }, []);

  const lat = t?.rider?.latitude;
  const lng = t?.rider?.longitude;
  const rider = useMemo(() => (lat != null && lng != null ? { latitude: lat, longitude: lng } : null), [lat, lng]);
  useEffect(() => {
    if (!rider) return;
    if (!placed.current) {
      riderAt.setValue({ ...rider, latitudeDelta: 0, longitudeDelta: 0 });
      placed.current = true;
      return;
    }
    riderAt.timing({ ...rider, latitudeDelta: 0, longitudeDelta: 0, duration: 3500, useNativeDriver: false, toValue: 0 }).start();
  }, [rider, riderAt]);

  // Frame the rider and the door once, when both are known; after that the customer can pan freely.
  useEffect(() => {
    if (framed.current || !map.current || !t?.door) return;
    const pts = [t.door, ...(rider ? [rider] : []), ...(t.market ? [t.market] : [])];
    if (pts.length < 2) return;
    framed.current = true;
    map.current.fitToCoordinates(pts, { edgePadding: { top: 60, right: 50, bottom: 60, left: 50 }, animated: true });
  }, [t?.door, t?.market, rider]);

  if (!t || !t.live) return null;

  const line = t.route?.polyline && rider ? ahead(decode(t.route.polyline), rider) : [];
  const eta = t.route?.eta_at ? new Date(t.route.eta_at) : null;
  const mins = eta ? Math.max(1, Math.round((eta.getTime() - now) / 60000)) : null;
  const start = t.door ?? t.market ?? rider;

  return (
    <Card className="gap-3 overflow-hidden p-0">
      <View className="gap-0.5 px-4 pt-4">
        <Text className="text-xs font-bold uppercase tracking-wide text-faint">{t.rider_name || 'Your rider'} is on the way</Text>
        {eta && mins != null ? (
          <Text className="text-2xl font-extrabold tracking-tight text-ink">
            Arriving about {clockTime(eta.toISOString())} <Text className="text-base font-semibold text-muted">· {mins} min</Text>
          </Text>
        ) : (
          <Text className="text-lg font-bold text-ink">{rider ? 'Working out the route…' : 'Waiting for the rider’s location…'}</Text>
        )}
        {t.rider?.stale && t.rider.seen_at ? (
          <Text className="text-xs font-semibold text-amber-700">Last seen {ago(t.rider.seen_at)}. Their phone may have lost signal.</Text>
        ) : null}
      </View>

      {start ? (
        <MapView
          ref={map}
          style={{ height: 260, width: '100%' }}
          initialRegion={{ ...start, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
          showsUserLocation={false}
          toolbarEnabled={false}>
          {line.length > 1 ? <Polyline coordinates={line} strokeColor="#D9702F" strokeWidth={5} /> : null}
          {t.market ? <Marker coordinate={t.market} title={t.market.name} pinColor="#A8AD5C" /> : null}
          {t.door ? <Marker coordinate={t.door} title="Your door" pinColor="#1A1A1A" /> : null}
          {rider ? (
            <GlidingMarker coordinate={riderAt} anchor={{ x: 0.5, y: 0.5 }} flat tracksViewChanges={false} title={t.rider_name || 'Your rider'}>
              <RiderDot heading={t.rider?.heading ?? null} />
            </GlidingMarker>
          ) : null}
        </MapView>
      ) : null}

      {t.rider_phone ? (
        <View className="px-4 pb-4">
          <Button label={`Call ${t.rider_name || 'your rider'}`} variant="outline" onPress={() => void Linking.openURL(`tel:${t.rider_phone}`)} />
        </View>
      ) : (
        <View className="pb-1" />
      )}
    </Card>
  );
}
