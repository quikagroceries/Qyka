import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, View } from 'react-native';

import { Image } from '@/components/Image';
import { Text } from '@/components/Text';
import { Button, Card, Field, SafeAreaView } from '@/components/ui';
import { api, type ReviewStall, type StallPrice } from '@/lib/api';
import { clockTime, dayLabel, naira } from '@/lib/format';
import { pinHere } from '@/lib/pinHere';

// One stall in the hub's market: pin where it really is (standing at it), and keep its prices for a vendor who
// doesn't keep them on the website. Agents see the pin on their market map and the prices when they search.

const STATUS: Record<string, string> = { confirmed: 'Confirmed', pending: 'Waiting to be confirmed' };

function PriceLine({ stallId, line, onChanged }: { stallId: string; line: StallPrice; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [item, setItem] = useState(line.item);
  const [unit, setUnit] = useState(line.unit ?? '');
  const [price, setPrice] = useState(String(Number(line.price)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await api.updateStallPrice(stallId, line.id, { item: item.trim(), unit: unit.trim() || null, price });
      setEditing(false);
      onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = () =>
    Alert.alert('Remove this price?', line.item, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void api.removeStallPrice(stallId, line.id).then(onChanged).catch((e: Error) => setError(e.message)) },
    ]);

  if (editing) {
    return (
      <View className="gap-2 border-t border-line py-3">
        <Field placeholder="What they sell" value={item} onChangeText={setItem} />
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Field placeholder="Per… (optional)" value={unit} onChangeText={setUnit} />
          </View>
          <View className="w-32">
            <Field placeholder="₦ price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
          </View>
        </View>
        {error ? <Text className="text-sm font-semibold text-red-700">{error}</Text> : null}
        <View className="flex-row gap-2">
          <Button label="Save" className="flex-1" busy={busy} disabled={!item.trim() || !(Number(price) > 0)} onPress={() => void save()} />
          <Button label="Cancel" variant="neutral" className="flex-1" onPress={() => setEditing(false)} />
        </View>
      </View>
    );
  }
  return (
    <Pressable onPress={() => setEditing(true)} onLongPress={remove} className="flex-row items-center gap-3 border-t border-line py-3 active:bg-surface-2">
      <View className="flex-1">
        <Text className="text-base font-semibold text-ink">
          {line.item}
          {line.unit ? <Text className="font-normal text-muted"> · {line.unit}</Text> : null}
        </Text>
        <Text className="text-xs text-muted">
          {line.source === 'vendor' ? 'Set by the vendor' : line.source === 'hub' ? 'Set by the hub' : 'Set by an agent'}
          {line.updated_at ? ` · ${dayLabel(line.updated_at)}` : ''}
        </Text>
        {error ? <Text className="text-sm font-semibold text-red-700">{error}</Text> : null}
      </View>
      <Text className="text-base font-bold text-ink">{naira(Number(line.price))}</Text>
    </Pressable>
  );
}

export default function HubStallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [stall, setStall] = useState<ReviewStall | null>(null);
  const [prices, setPrices] = useState<StallPrice[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pinning, setPinning] = useState(false);
  const [item, setItem] = useState('');
  const [unit, setUnit] = useState('');
  const [price, setPrice] = useState('');
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, p] = await Promise.all([api.getHubStall(id), api.getStallPrices(id)]);
      setStall(s);
      setPrices(p);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);
  // Fresh each time the page comes into view.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const pin = async () => {
    setPinning(true);
    setError('');
    setNotice('');
    try {
      setStall(await api.pinStall(id, await pinHere()));
      setNotice('Pinned. Agents now see the stall here on their map.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPinning(false);
    }
  };
  const add = async () => {
    setAdding(true);
    setError('');
    try {
      await api.addStallPrice(id, { item: item.trim(), unit: unit.trim() || null, price });
      setItem('');
      setUnit('');
      setPrice('');
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAdding(false);
    }
  };

  const at = stall?.pinned_latitude != null ? { latitude: stall.pinned_latitude, longitude: stall.pinned_longitude! } : stall?.latitude != null ? { latitude: stall.latitude, longitude: stall.longitude! } : null;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <ScrollView contentContainerClassName="gap-4 px-5 pb-10 pt-3" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/shopkeeper'))} hitSlop={10} accessibilityLabel="Back" className="h-11 w-11 items-center justify-center rounded-full bg-surface active:bg-sunken">
          <Text className="text-2xl text-ink">‹</Text>
        </Pressable>

        {error ? <Text className="text-sm font-semibold text-red-700">{error}</Text> : null}
        {notice ? <Text className="rounded-2xl bg-brand-green/15 px-4 py-3 text-sm font-semibold text-brand-army">{notice}</Text> : null}

        {!stall ? (
          <Text className="text-center text-muted">Loading…</Text>
        ) : (
          <>
            {stall.photo_ref ? (
              <Image source={{ uri: stall.photo_ref }} className="h-48 w-full rounded-3xl bg-sunken" resizeMode="cover" />
            ) : (
              <Image source={require('../../../../../assets/illustrations/stall-owner.webp')} resizeMode="contain" className="h-36 w-full" />
            )}
            <View className="gap-1">
              <Text className="text-2xl font-extrabold tracking-tight text-ink">{stall.name}</Text>
              {stall.stall_description ? <Text className="text-sm text-muted">{stall.stall_description}</Text> : null}
              <Text className="text-sm text-muted">
                {STATUS[stall.status] ?? stall.status}
                {stall.account_name ? ` · Paid to ${stall.account_name}` : ''}
              </Text>
            </View>

            <Card className="gap-2">
              <Text className="text-base font-bold text-ink">Where it is</Text>
              <Text className="text-sm text-muted">
                {stall.pinned_at
                  ? `Pinned by ${stall.pinned_by ?? 'the hub'} ${dayLabel(stall.pinned_at)} at ${clockTime(stall.pinned_at)} (±${Math.round(stall.pinned_accuracy_m ?? 0)} m).`
                  : "Not pinned yet: agents see where it was registered from, which can be tens of metres out. Stand at the stall and pin it."}
              </Text>
              <View className="flex-row gap-2">
                <Button label={stall.pinned_at ? "I'm at it: pin again" : "I'm at this stall: pin it"} className="flex-1" busy={pinning} onPress={() => void pin()} />
                {at ? (
                  <Button label="Directions" variant="outline" className="flex-1" onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${at.latitude},${at.longitude}`)} />
                ) : null}
              </View>
            </Card>

            <Card className="gap-1">
              <Text className="text-base font-bold text-ink">Prices</Text>
              <Text className="text-xs text-muted">Agents search these to find who sells what. Tap a price to change it; press and hold to remove it.</Text>
              {prices && prices.length === 0 ? <Text className="py-2 text-sm text-muted">No prices yet.</Text> : null}
              {(prices ?? []).map((p) => (
                <PriceLine key={p.id} stallId={stall.id} line={p} onChanged={() => void load()} />
              ))}
              <View className="mt-2 gap-2 border-t border-line pt-3">
                <Text className="text-sm font-semibold text-ink">Add a price</Text>
                <Field placeholder="e.g. Tomatoes, big basket" value={item} onChangeText={setItem} />
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Field placeholder="Per… (optional)" value={unit} onChangeText={setUnit} />
                  </View>
                  <View className="w-32">
                    <Field placeholder="₦ price" value={price} onChangeText={setPrice} keyboardType="decimal-pad" />
                  </View>
                </View>
                <Button label="Add" busy={adding} disabled={!item.trim() || !(Number(price) > 0)} onPress={() => void add()} />
              </View>
            </Card>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
