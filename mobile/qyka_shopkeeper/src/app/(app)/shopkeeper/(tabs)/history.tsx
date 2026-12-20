import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { useTabBarClearance } from '@/components/FloatingTabBar';
import { Image } from '@/components/Image';
import PageHeader from '@/components/PageHeader';
import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import { api } from '@/lib/api';
import { clockTime, dayLabel, naira, shortId } from '@/lib/format';
import type { HubOrder } from '@/lib/types';

// Every order that has left this hub, from the server: it's there after the app closes and on any phone.

const STATUS: Record<string, { label: string; tone: string }> = {
  out_for_delivery: { label: 'On its way', tone: 'bg-brand-orange/15 text-brand-orange-dark' },
  delivered: { label: 'Delivered', tone: 'bg-brand-green/15 text-brand-army' },
  closed: { label: 'Delivered', tone: 'bg-brand-green/15 text-brand-army' },
  disputed: { label: 'Disputed', tone: 'bg-red-100 text-red-700' },
  cancelled: { label: 'Cancelled', tone: 'bg-sunken text-muted' },
  cancelled_unpaid: { label: 'Cancelled', tone: 'bg-sunken text-muted' },
};

/** When it left the hub (or, for one that never did, when it was dropped). */
const leftAt = (o: HubOrder) => o.dispatched_at ?? o.dropped_at_hub_at;

function Row({ order, first, onOpen }: { order: HubOrder; first: boolean; onOpen: () => void }) {
  const s = STATUS[order.status] ?? { label: order.status.replace(/_/g, ' '), tone: 'bg-sunken text-muted' };
  const at = leftAt(order);
  return (
    <Pressable onPress={onOpen} className={'flex-row items-center gap-3 px-4 py-3.5 active:bg-surface-2 ' + (first ? '' : 'border-t border-line')}>
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-bold text-ink">#{shortId(order.id)}</Text>
        <Text className="text-xs text-muted" numberOfLines={1}>
          {order.dispatched_at ? `To ${order.rider_name || 'a rider'}` : 'Never left with a rider'}
          {at ? ` · ${clockTime(at)}` : ''}
        </Text>
      </View>
      <View className="items-end gap-1">
        <Text className={'overflow-hidden rounded-full px-2.5 py-0.5 text-xs font-bold ' + s.tone}>{s.label}</Text>
        {order.hub_fee && order.dispatched_at ? (
          <Text className={'text-xs font-semibold ' + (order.fee_earned ? 'text-brand-army' : 'text-faint')}>
            {naira(order.hub_fee)} · {order.fee_earned ? 'earned' : 'pending'}
          </Text>
        ) : null}
      </View>
      <Text className="text-xl text-faint">›</Text>
    </Pressable>
  );
}

export default function HubHistory() {
  const tabClearance = useTabBarClearance();
  const router = useRouter();
  const [orders, setOrders] = useState<HubOrder[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setOrders(await api.getHubHistory());
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  // Fresh each time the tab is opened (a hand-over a moment ago shows straight away).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // Grouped by day, newest first (the server already sends them in that order).
  const groups: { day: string; orders: HubOrder[] }[] = [];
  for (const o of orders ?? []) {
    const at = leftAt(o);
    const day = at ? dayLabel(at) : 'Earlier';
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.orders.push(o);
    else groups.push({ day, orders: [o] });
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={[]}>
      <ScrollView
        contentContainerClassName="gap-5 px-5 pt-3"
        contentContainerStyle={{ paddingBottom: tabClearance }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} />}>
        <PageHeader top="Order" accent="history" subtitle="Every order that has left your hub. Tap one to see what was in the bag." />

        {error ? (
          <View className="items-center gap-3">
            <Text className="text-center text-sm font-semibold text-red-700">{error}</Text>
            <Button label="Try again" variant="outline" onPress={() => void load()} />
          </View>
        ) : orders === null ? (
          <Text className="text-center text-muted">Loading…</Text>
        ) : orders.length === 0 ? (
          <View className="items-center gap-2">
            <Image source={require('../../../../../assets/illustrations/empty-history.webp')} resizeMode="contain" style={{ width: 210, height: 160 }} />
            <Text className="text-center text-base text-muted">Nothing yet. Orders show here once they leave with a rider.</Text>
          </View>
        ) : (
          groups.map((g) => (
            <View key={g.day} className="gap-2">
              <Text className="ml-1 text-sm font-bold text-muted">{g.day}</Text>
              <View className="overflow-hidden rounded-3xl border border-line bg-surface ios:shadow-sm">
                {g.orders.map((o, i) => (
                  <Row key={o.id} order={o} first={i === 0} onOpen={() => router.push(`/shopkeeper/orders/${o.id}`)} />
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
