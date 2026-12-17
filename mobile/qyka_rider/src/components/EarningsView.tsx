import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeInDown } from 'react-native-reanimated';

import OrderBackdrop from '@/components/customer/OrderBackdrop';
import PageHeader from '@/components/PageHeader';
import StatTiles from '@/components/StatTiles';
import { Text } from '@/components/Text';
import { ART, Button, EmptyState, ListCard, MONEY_INK, MONEY_MUTED, MoneyCard, SafeAreaView } from '@/components/ui';
import { clockTime, dayLabel, naira, shortId } from '@/lib/format';
import { useServerEarnings } from '@/lib/earnings';
import { useAvailable } from '@/lib/payouts';
import { useColors } from '@/lib/theme';

/** Real figures from the server. */
export type LiveEarnings = { today: string; week: string; total: string; pending: string; count: number; recent: { id: string; amount: string; at: string }[] };

/**
 * Money earned, for the agent, the rider and the hub: what's been earned, what's still waiting on a customer's confirmation, and each
 * order's fee. `unit` is what you're paid per (order, delivery...).
 */
export default function EarningsView({ subtitle, unit = 'deliveries', live }: { subtitle: string; unit?: string; live: LiveEarnings }) {
  const router = useRouter();
  const available = useAvailable();
  // One group per day, newest first, like a statement.
  const days: { label: string; rows: LiveEarnings['recent'] }[] = [];
  [...live.recent]
    .sort((a, b) => b.at.localeCompare(a.at))
    .forEach((r) => {
      const label = dayLabel(r.at);
      const last = days[days.length - 1];
      if (last && last.label === label) last.rows.push(r);
      else days.push({ label, rows: [r] });
    });

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={[]}>
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-32 pt-3" showsVerticalScrollIndicator={false}>
        <PageHeader top="Your" accent="earnings" subtitle={subtitle} art={unit === 'deliveries' ? require('../../assets/illustrations/dispatch-rider.webp') : require('../../assets/illustrations/shopper-agent.webp')} artSize={ART.header} />

        <MoneyCard delay={60} className="gap-4">
          <View className="flex-row items-end justify-between">
            <View className="gap-0.5">
              <Text className={`text-sm font-semibold ${MONEY_MUTED}`}>Earned so far</Text>
              <Text className={`text-[36px] font-extrabold leading-[42px] tracking-tight ${MONEY_INK}`}>{naira(live.total)}</Text>
            </View>
            <View className="items-end gap-0.5">
              <Text className={`text-xs font-semibold ${MONEY_MUTED}`}>Pending</Text>
              <Text className={`text-base font-extrabold ${MONEY_INK}`}>{naira(live.pending)}</Text>
            </View>
          </View>
          <Text className={`text-xs leading-4 ${MONEY_MUTED}`}>Pending money is released once the customer confirms the order.</Text>
          <View className="flex-row items-center justify-between gap-3 rounded-2xl bg-surface px-4 py-3">
            <View>
              <Text className="text-xs font-semibold text-ink/70">Ready to withdraw</Text>
              <Text className="text-lg font-extrabold text-ink">{available === null ? '…' : naira(available)}</Text>
            </View>
            <Button label="Withdraw" className="min-h-[44px] px-5" onPress={() => router.push('/payouts')} />
          </View>
        </MoneyCard>

        <StatTiles
          items={[
            { value: naira(live.today), label: 'Today', art: require('../../assets/illustrations/wallet.webp'), tint: 'bg-brand-green/15', hot: true },
            { value: naira(live.week), label: 'This week', art: require('../../assets/illustrations/final-door-handoff.webp'), tint: 'bg-brand-green/15' },
            { value: live.count, label: unit.charAt(0).toUpperCase() + unit.slice(1), art: require('../../assets/illustrations/grocery-basket.webp'), tint: 'bg-brand-green/15' },
          ]}
        />

        <View className="gap-4">
          <View className="flex-row items-baseline justify-between">
            <Text className="text-lg font-extrabold tracking-tight text-ink">History</Text>
            <Text className="text-xs font-semibold text-muted">{naira(live.total)} earned in total</Text>
          </View>

          {days.length === 0 ? (
            <EmptyState art={require('../../assets/illustrations/final-door-handoff.webp')} title="No earnings yet" body="Your fee shows up here once a customer confirms the order." />
          ) : (
            days.map((day, di) => (
              <Animated.View key={day.label} entering={FadeInDown.delay(di * 80).duration(450)} className="gap-2">
                <Text className="ml-2 text-xs font-bold uppercase tracking-wide text-faint">{day.label}</Text>
                <ListCard>
                  {day.rows.map((r) => (
                    <View key={r.id} className="flex-row items-center gap-3 px-4 py-3.5">
                      <View className="h-12 w-12 items-center justify-center rounded-2xl bg-brand-green/15">
                        <Image source={require('../../assets/illustrations/grocery-basket.webp')} resizeMode="contain" style={ART.tile} />
                      </View>
                      <View className="flex-1 gap-0.5">
                        <Text className="text-base font-bold text-ink" numberOfLines={1}>
                          Order #{shortId(r.id)}
                        </Text>
                        <Text className="text-xs text-muted">Completed · {clockTime(r.at)}</Text>
                      </View>
                      <View className="items-end gap-1">
                        <Text className="text-base font-extrabold text-brand-army">+{naira(r.amount)}</Text>
                        <View className="rounded-full bg-brand-green/15 px-2 py-0.5">
                          <Text className="text-[10px] font-bold text-brand-army">Paid</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </ListCard>
              </Animated.View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** The rider's or the hub's earnings screen: loads the server's figures, then shows them. */
export function ServerEarnings({ kind, subtitle, unit }: { kind: 'rider' | 'hub'; subtitle: string; unit?: string }) {
  const colors = useColors();
  const { data, error, loaded } = useServerEarnings(kind);
  if (!data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: colors.canvas }}>
        <Text style={{ textAlign: 'center', color: error ? colors.danger : colors.muted }}>{loaded && error ? error : 'Loading your earnings…'}</Text>
      </View>
    );
  }
  return (
    <EarningsView
      subtitle={subtitle}
      unit={unit}
      live={{
        today: data.earnings_today,
        week: data.earnings_week,
        total: data.earnings_total,
        pending: '0.00',
        count: data.completed_count,
        recent: data.recent.map((r) => ({ id: r.order_id, amount: r.amount, at: r.delivered_at })),
      }}
    />
  );
}
