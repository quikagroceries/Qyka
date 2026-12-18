import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import OrderBackdrop from '@/components/customer/OrderBackdrop';
import PageHeader from '@/components/PageHeader';
import { Text } from '@/components/Text';
import { Button, Card, Field, ItemArt, SafeAreaView } from '@/components/ui';
import { api, type PriceGuide, type PriceLine } from '@/lib/api';
import { useMarkets } from '@/lib/catalog';
import { ago, naira } from '@/lib/format';
import { listDraft } from '@/lib/listDraft';

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'produce', label: 'Vegetables & fruit' },
  { id: 'grains', label: 'Grains & beans' },
  { id: 'provisions', label: 'Provisions' },
  { id: 'protein', label: 'Meat & eggs' },
  { id: 'fish', label: 'Fish' },
  { id: 'spices', label: 'Spices & seasoning' },
  { id: 'household', label: 'Household' },
];
const labelOf = (id: string) => CATEGORIES.find((c) => c.id === id)?.label ?? 'Other';

/** "₦3,000 – ₦4,000", or one price. */
export const priceRange = (p: PriceLine) => (p.price_high ? `${naira(p.price_low)} – ${naira(p.price_high)}` : naira(p.price_low));

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      className={'rounded-full border px-4 py-2 ' + (on ? 'border-brand-orange bg-brand-orange' : 'border-line bg-surface active:bg-sunken')}>
      <Text className={'text-sm font-bold ' + (on ? 'text-ink' : 'text-muted')}>{label}</Text>
    </Pressable>
  );
}

/**
 * The market price guide: what everyday items usually cost at a market, kept by Qyka staff and the market's hub, with
 * the latest price a Qyka agent actually paid beside it. Open to guests. "Add" puts an item on the shopping list
 * (with the top of its range as the expected price), ready on the Order screen.
 */
export default function Prices() {
  const router = useRouter();
  const { market: marketParam } = useLocalSearchParams<{ market?: string }>();
  const { markets, error: marketsError, retry } = useMarkets();
  const [picked, setMarketId] = useState<string | null>(null);
  const [guide, setGuide] = useState<PriceGuide | null>(null);
  const [problem, setProblem] = useState<{ market: string; message: string } | null>(null);
  const [tries, setTries] = useState(0);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);

  // How many prices each market has: markets with a guide go first, and the screen opens on one of them.
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    api
      .pricedMarkets()
      .then((c) => alive && setCounts(c))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const open = markets.filter((m) => m.status !== 'coming_soon').sort((a, b) => Number(!!counts[b.id]) - Number(!!counts[a.id]));
  const marketId = picked ?? marketParam ?? open[0]?.id ?? null;

  useEffect(() => {
    if (!marketId) return;
    let alive = true;
    api
      .getPriceGuide(marketId)
      .then((g) => {
        if (!alive) return;
        setGuide(g);
        setProblem(null);
      })
      .catch((e: Error) => alive && setProblem({ market: marketId, message: e.message }));
    return () => {
      alive = false;
    };
  }, [marketId, tries]);
  const failed = problem?.market === marketId ? problem.message : '';
  const loading = !failed && guide?.market_id !== marketId;

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (guide?.items ?? []).filter(
      (p) => (!category || p.category === category) && words.every((w) => `${p.item} ${p.unit ?? ''}`.toLowerCase().includes(w.replace(/s$/, ''))),
    );
  }, [guide, query, category]);
  const groups = useMemo(() => {
    const out: { id: string; lines: PriceLine[] }[] = [];
    for (const p of shown) {
      const last = out[out.length - 1];
      if (last && last.id === p.category) last.lines.push(p);
      else out.push({ id: p.category, lines: [p] });
    }
    return out;
  }, [shown]);
  const hasCategories = new Set((guide?.items ?? []).map((p) => p.category));

  const add = (p: PriceLine) => {
    listDraft.add({ item: p.unit ? `${p.item} (${p.unit})` : p.item, price: Math.round(Number(p.price_high ?? p.price_low)) });
    setAdded((cur) => [...cur, p.id]);
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-32 pt-3" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer/new-order'))} hitSlop={10} accessibilityLabel="Back" className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
          <Text className="text-2xl text-ink">‹</Text>
        </Pressable>
        <PageHeader
          top="Market"
          accent="prices"
          subtitle="What things usually cost, so you can plan your list and budget."
          art={require('../../../../assets/illustrations/market-stall-produce.webp')}
        />

        {marketsError ? (
          <Card>
            <Text className="text-center text-sm text-muted">{marketsError}</Text>
            <Button label="Try again" variant="outline" onPress={retry} />
          </Card>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-5">
            {open.map((m) => (
              <Chip key={m.id} label={m.name} on={m.id === marketId} onPress={() => setMarketId(m.id)} />
            ))}
          </ScrollView>
        )}

        <Field value={query} onChangeText={setQuery} placeholder="Search, like rice or tomatoes" returnKeyType="search" autoCorrect={false} />

        {hasCategories.size > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-5">
            <Chip label="All" on={!category} onPress={() => setCategory(null)} />
            {CATEGORIES.filter((c) => hasCategories.has(c.id)).map((c) => (
              <Chip key={c.id} label={c.label} on={category === c.id} onPress={() => setCategory(category === c.id ? null : c.id)} />
            ))}
          </ScrollView>
        ) : null}

        {failed ? (
          <Card>
            <Text className="text-center text-sm text-muted">{failed}</Text>
            <Button label="Try again" variant="outline" onPress={() => setTries((t) => t + 1)} />
          </Card>
        ) : loading ? (
          <Text className="text-center text-sm text-muted">Loading prices…</Text>
        ) : guide && guide.items.length === 0 ? (
          <Card>
            <Text className="text-center text-base font-bold text-ink">No prices for {guide.market_name} yet</Text>
            <Text className="text-center text-sm leading-5 text-muted">Our team is adding them. You can still order: write roughly what you expect to pay, and your agent tells you the real prices before buying.</Text>
          </Card>
        ) : guide && shown.length === 0 ? (
          <Text className="text-center text-sm text-muted">Nothing matches that. Try another word.</Text>
        ) : (
          groups.map((g, gi) => (
            <Animated.View key={g.id + gi} entering={FadeInDown.duration(300)} className="gap-2">
              <Text className="ml-2 text-xs font-bold uppercase tracking-wide text-faint">{labelOf(g.id)}</Text>
              <Card className="gap-0 py-2">
                {g.lines.map((p, i) => {
                  const done = added.includes(p.id);
                  return (
                    <View key={p.id} className={'gap-1.5 py-3 ' + (i > 0 ? 'border-t border-dashed border-line-strong' : '')}>
                      <View className="flex-row items-center gap-3">
                        <ItemArt name={p.item} />
                        <View className="flex-1">
                          <Text className="text-base font-bold text-ink">{p.item}</Text>
                          {p.unit ? <Text className="text-sm text-muted">{p.unit}</Text> : null}
                        </View>
                        <Text className="text-base font-extrabold text-brand-army">{priceRange(p)}</Text>
                      </View>
                      <View className="flex-row items-center gap-3 pl-12">
                        <Text className="flex-1 text-xs leading-4 text-faint">
                          {p.recent_paid ? `Last bought on Qyka: ${naira(p.recent_paid.price)} for "${p.recent_paid.description}", ${ago(p.recent_paid.paid_at)}` : p.updated_at ? `Checked ${ago(p.updated_at)}` : ''}
                        </Text>
                        <Pressable
                          onPress={() => add(p)}
                          disabled={done}
                          accessibilityRole="button"
                          accessibilityLabel={done ? `${p.item} added to your list` : `Add ${p.item} to your list`}
                          className={'rounded-full px-4 py-1.5 ' + (done ? 'bg-brand-green/20' : 'border border-brand-orange bg-surface active:bg-sunken')}>
                          <Text className={'text-sm font-bold ' + (done ? 'text-brand-army' : 'text-brand-orange-dark')}>{done ? '✓ Added' : '+ Add'}</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </Card>
            </Animated.View>
          ))
        )}

        {guide && guide.items.length > 0 ? (
          <Text className="px-2 text-center text-xs leading-4 text-faint">
            These are usual prices, checked by Qyka and the market hub. Prices change. Your agent bargains for you and tells you the real price before buying.
          </Text>
        ) : null}
      </ScrollView>

      {added.length > 0 ? (
        <View className="absolute bottom-6 left-5 right-5">
          <Button label={`Go to my list (${added.length} added)`} onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer/new-order'))} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}
