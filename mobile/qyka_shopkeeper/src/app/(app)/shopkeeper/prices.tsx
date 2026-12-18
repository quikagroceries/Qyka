import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import OrderBackdrop from '@/components/customer/OrderBackdrop';
import PageHeader from '@/components/PageHeader';
import { Text } from '@/components/Text';
import { Button, Card, Field, ItemArt, SafeAreaView } from '@/components/ui';
import { api, type PriceBody, type PriceGuide, type PriceLine } from '@/lib/api';
import { confirmDialog } from '@/lib/dialog';
import { ago, naira } from '@/lib/format';

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'produce', label: 'Vegetables & fruit' },
  { id: 'grains', label: 'Grains & beans' },
  { id: 'provisions', label: 'Provisions' },
  { id: 'protein', label: 'Meat & eggs' },
  { id: 'fish', label: 'Fish' },
  { id: 'spices', label: 'Spices & seasoning' },
  { id: 'household', label: 'Household' },
];
// Older than two weeks: worth checking again.
const STALE_MS = 14 * 24 * 60 * 60 * 1000;

type Draft = { item: string; unit: string; category: string; low: string; high: string };
const EMPTY: Draft = { item: '', unit: '', category: 'produce', low: '', high: '' };
const staleCount = (g: PriceGuide) => g.items.filter((p) => p.updated_at && Date.now() - new Date(p.updated_at).getTime() > STALE_MS).length;
const digits = (v: string) => v.replace(/\D/g, '');
const toDraft = (p: PriceLine): Draft => ({
  item: p.item,
  unit: p.unit ?? '',
  category: p.category,
  low: String(Math.round(Number(p.price_low))),
  high: p.price_high ? String(Math.round(Number(p.price_high))) : '',
});
const toBody = (d: Draft): PriceBody => ({ item: d.item.trim(), unit: d.unit.trim() || null, category: d.category, price_low: digits(d.low), price_high: digits(d.high) || null });

/** Item, unit, category and the usual range. Used to add a line and to change one. */
function PriceForm({ draft, onChange, onSave, onCancel, busy, saveLabel, problem }: { draft: Draft; onChange: (d: Draft) => void; onSave: () => void; onCancel?: () => void; busy: boolean; saveLabel: string; problem: string }) {
  return (
    <View className="gap-3">
      <Field placeholder="Item, like Tomatoes" value={draft.item} onChangeText={(item) => onChange({ ...draft, item })} maxLength={80} />
      <Field placeholder="Unit, like small basket (optional)" value={draft.unit} onChangeText={(unit) => onChange({ ...draft, unit })} maxLength={60} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
        {CATEGORIES.map((c) => {
          const on = c.id === draft.category;
          return (
            <Pressable
              key={c.id}
              onPress={() => onChange({ ...draft, category: c.id })}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              className={'rounded-full border px-3.5 py-1.5 ' + (on ? 'border-brand-orange bg-brand-orange' : 'border-line bg-surface')}>
              <Text className={'text-sm font-bold ' + (on ? 'text-ink' : 'text-muted')}>{c.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <View className="flex-row gap-2">
        <Field className="flex-1" placeholder="From ₦" value={draft.low} onChangeText={(low) => onChange({ ...draft, low: digits(low) })} keyboardType="number-pad" />
        <Field className="flex-1" placeholder="To ₦ (optional)" value={draft.high} onChangeText={(high) => onChange({ ...draft, high: digits(high) })} keyboardType="number-pad" />
      </View>
      {problem ? <Text className="text-center text-sm font-semibold text-red-700">{problem}</Text> : null}
      <View className="flex-row gap-2">
        <Button label={saveLabel} className="flex-1" busy={busy} disabled={!draft.item.trim() || !draft.low} onPress={onSave} />
        {onCancel ? <Button label="Cancel" variant="neutral" className="flex-1" onPress={onCancel} /> : null}
      </View>
    </View>
  );
}

/**
 * The hub keeps its market's price guide: what everyday items usually cost here. Customers see it in the Qyka app and
 * on the website before they order. Qyka staff can change it too; what agents actually paid shows under each line.
 */
export default function HubPrices() {
  const router = useRouter();
  const [guide, setGuide] = useState<PriceGuide | null>(null);
  // How many lines are over two weeks old, worked out when the guide arrives.
  const [stale, setStale] = useState(0);
  const show = useCallback((g: PriceGuide) => {
    setGuide(g);
    setStale(staleCount(g));
  }, []);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [editing, setEditing] = useState<{ id: string; draft: Draft } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    try {
      show(await api.getHubPrices());
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [show]);
  useEffect(() => {
    let alive = true;
    api
      .getHubPrices()
      .then((g) => alive && show(g))
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [show]);

  const save = async (fn: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    setProblem('');
    try {
      await fn();
      done();
      await load();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (p: PriceLine) => {
    if (!(await confirmDialog({ title: `Remove ${p.item}?`, message: 'Customers will stop seeing its price.', confirmLabel: 'Remove', danger: true }))) return;
    try {
      await api.removeHubPrice(p.id);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const items = guide?.items ?? [];
  const groups = CATEGORIES.map((c) => ({ ...c, lines: items.filter((p) => p.category === c.id) })).filter((g) => g.lines.length > 0);

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <OrderBackdrop />
      <ScrollView
        contentContainerClassName="gap-5 px-5 pb-16 pt-3"
        keyboardShouldPersistTaps="handled"
        // The price fields sit low on the page: make room for the keyboard and keep the field being typed in visible.
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/shopkeeper'))} hitSlop={10} accessibilityLabel="Back" className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
          <Text className="text-2xl text-ink">‹</Text>
        </Pressable>
        <PageHeader
          top="Market"
          accent="prices"
          subtitle={guide ? `The usual prices in ${guide.market_name}. Customers see them before they order, so keep them current.` : 'The usual prices in your market.'}
          art={require('../../../../assets/illustrations/market-stall-produce.webp')}
        />
        {error ? (
          <Card>
            <Text className="text-center text-sm text-muted">{error}</Text>
            <Button label="Try again" variant="outline" onPress={() => void load()} />
          </Card>
        ) : null}
        {stale > 0 ? (
          <Text className="rounded-2xl bg-brand-orange/10 px-4 py-3 text-sm text-ink">
            {stale === 1 ? '1 price was' : `${stale} prices were`} last checked over two weeks ago. Check {stale === 1 ? 'it' : 'them'} in the market and update.
          </Text>
        ) : null}

        <Card accent={adding}>
          {adding ? (
            <>
              <Text className="text-base font-extrabold text-ink">Add an item</Text>
              <Text className="text-sm leading-5 text-muted">A range is best, like ₦3,000 to ₦4,000. Leave &quot;To&quot; empty if there is one usual price.</Text>
              <PriceForm
                draft={draft}
                onChange={setDraft}
                busy={busy}
                problem={problem}
                saveLabel="Add"
                onSave={() => save(() => api.addHubPrice(toBody(draft)), () => setDraft({ ...EMPTY, category: draft.category }))}
                onCancel={() => {
                  setAdding(false);
                  setProblem('');
                }}
              />
            </>
          ) : (
            <Button label="+ Add an item" onPress={() => { setEditing(null); setProblem(''); setAdding(true); }} />
          )}
        </Card>

        {guide && items.length === 0 ? (
          <Text className="px-2 text-center text-sm leading-5 text-muted">No prices yet. Start with what people buy most: tomatoes, pepper, onions, rice, garri, beans and oil.</Text>
        ) : null}

        {groups.map((g) => (
          <View key={g.id} className="gap-2">
            <Text className="ml-2 text-xs font-bold uppercase tracking-wide text-faint">{g.label}</Text>
            <Card className="gap-0 py-2">
              {g.lines.map((p, i) => (
                <View key={p.id} className={'gap-2 py-3 ' + (i > 0 ? 'border-t border-dashed border-line-strong' : '')}>
                  {editing?.id === p.id ? (
                    <PriceForm
                      draft={editing.draft}
                      onChange={(d) => setEditing({ id: p.id, draft: d })}
                      busy={busy}
                      problem={problem}
                      saveLabel="Save"
                      onSave={() => save(() => api.changeHubPrice(p.id, toBody(editing.draft)), () => setEditing(null))}
                      onCancel={() => {
                        setEditing(null);
                        setProblem('');
                      }}
                    />
                  ) : (
                    <>
                      <View className="flex-row items-center gap-3">
                        <ItemArt name={p.item} />
                        <View className="flex-1">
                          <Text className="text-base font-bold text-ink">{p.item}</Text>
                          {p.unit ? <Text className="text-sm text-muted">{p.unit}</Text> : null}
                        </View>
                        <Text className="text-base font-extrabold text-brand-army">
                          {naira(p.price_low)}
                          {p.price_high ? ` – ${naira(p.price_high)}` : ''}
                        </Text>
                      </View>
                      <Text className="pl-12 text-xs leading-4 text-faint">
                        Checked {ago(p.updated_at)} by {p.updated_by_role === 'hub' ? 'you' : 'Qyka'}
                        {p.recent_paid ? `. Agents last paid ${naira(p.recent_paid.price)} for "${p.recent_paid.description}"` : ''}
                      </Text>
                      <View className="flex-row gap-2 pl-12">
                        <Pressable onPress={() => { setAdding(false); setProblem(''); setEditing({ id: p.id, draft: toDraft(p) }); }} accessibilityRole="button" className="rounded-full border border-brand-orange px-4 py-1.5 active:bg-sunken">
                          <Text className="text-sm font-bold text-brand-orange-dark">Update price</Text>
                        </Pressable>
                        <Pressable onPress={() => void remove(p)} accessibilityRole="button" className="rounded-full border border-line px-4 py-1.5 active:bg-sunken">
                          <Text className="text-sm font-bold text-muted">Remove</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              ))}
            </Card>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
