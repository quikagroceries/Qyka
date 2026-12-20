import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { useTabBarClearance } from '@/components/FloatingTabBar';
import { Image } from '@/components/Image';
import PageHeader from '@/components/PageHeader';
import { Text } from '@/components/Text';
import { Button, Card, Field, SafeAreaView } from '@/components/ui';
import { api, type ReviewStall } from '@/lib/api';
import { clockTime, dayLabel } from '@/lib/format';
import { pinHere } from '@/lib/pinHere';

// New stalls agents have registered in this hub's market. An agent can't pay a stall until it's confirmed here,
// so the ones waiting come first, oldest first: an agent may be standing at that stall right now.

const DONE: Record<string, { label: string; tone: string }> = {
  confirmed: { label: 'Confirmed', tone: 'bg-brand-green/15 text-brand-army' },
  rejected: { label: 'Turned down', tone: 'bg-red-100 text-red-700' },
};

function Waiting({ stall, busy, onConfirm, onReject, onPin, onPhoto }: { stall: ReviewStall; busy: boolean; onConfirm: () => void; onReject: (note: string) => void; onPin: () => void; onPhoto: (uri: string) => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState('');
  // Registered from outside the market's edges, or with rough GPS: only an admin can confirm it.
  const adminOnly = stall.location_check === 'outside' || stall.location_check === 'vague';
  return (
    <Card className="gap-3">
      {stall.photo_ref ? (
        <Pressable onPress={() => onPhoto(stall.photo_ref!)} accessibilityLabel={`Photo of ${stall.name}`}>
          <Image source={{ uri: stall.photo_ref }} className="h-48 w-full rounded-2xl bg-sunken" resizeMode="cover" />
        </Pressable>
      ) : null}
      <View className="gap-0.5">
        <Text className="text-lg font-extrabold text-ink">{stall.name}</Text>
        {stall.stall_description ? <Text className="text-sm text-muted">{stall.stall_description}</Text> : null}
      </View>
      <View className="gap-1 rounded-2xl bg-surface-2 px-3 py-2.5">
        <Text className="text-sm text-ink">
          Paid to <Text className="font-extrabold">{stall.account_name ?? 'an account'}</Text>
          {stall.account_last4 ? ` (ending ${stall.account_last4})` : ''}
        </Text>
        <Text className="text-xs text-muted">
          Registered by {stall.registered_by ?? 'an agent'}
          {stall.created_at ? ` at ${clockTime(stall.created_at)}` : ''}
          {stall.location_check === 'inside' ? ' · inside the market' : stall.location_check === 'unchecked' ? ' · location not checked' : ''}
        </Text>
        {stall.pinned_at ? <Text className="text-xs font-semibold text-brand-army">📍 You pinned it (±{Math.round(stall.pinned_accuracy_m ?? 0)} m)</Text> : null}
      </View>
      {/* Optional, and more accurate than the agent's reading: stand at the stall and pin it. */}
      <Button label={stall.pinned_at ? "I'm at it: pin again" : "I'm at this stall: pin its location"} variant="outline" busy={busy} onPress={onPin} />
      {adminOnly ? (
        <Text className="rounded-2xl bg-brand-orange/10 px-3 py-2.5 text-sm text-ink">
          An admin will check this one: it was registered {stall.location_check === 'outside' ? "from outside the market's edges" : 'with GPS too rough to tell where'}.
        </Text>
      ) : (
        <Text className="text-xs leading-4 text-muted">Is this a real stall in your market, and is that the owner&apos;s name? Only confirm what you know.</Text>
      )}
      {adminOnly ? null : rejecting ? (
        <View className="gap-2">
          <Field placeholder="Why? The agent will see this" value={note} onChangeText={setNote} />
          <View className="flex-row gap-2">
            <Button label="Turn down" className="flex-1" busy={busy} disabled={!note.trim()} onPress={() => onReject(note.trim())} />
            <Button label="Back" variant="neutral" className="flex-1" onPress={() => setRejecting(false)} />
          </View>
        </View>
      ) : (
        <View className="flex-row gap-2">
          <Button label="Confirm" className="flex-1" busy={busy} onPress={onConfirm} />
          <Button label="Turn down" variant="outline" className="flex-1" disabled={busy} onPress={() => setRejecting(true)} />
        </View>
      )}
    </Card>
  );
}

export default function HubStalls() {
  const tabClearance = useTabBarClearance();
  const router = useRouter();
  // New stalls to confirm, or every stall in the market (to pin it and keep its prices).
  const [view, setView] = useState<'confirm' | 'all'>('confirm');
  const [all, setAll] = useState<ReviewStall[] | null>(null);
  const [stalls, setStalls] = useState<ReviewStall[] | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [mine, market] = await Promise.all([api.getHubStalls(), api.getMarketStalls()]);
      setStalls(mine);
      setAll(market);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  // Fresh each time the tab is opened, and every 15 s while it's open (a new stall shows without pulling down).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  useEffect(() => {
    const t = setInterval(() => void load(), 15_000);
    return () => clearInterval(t);
  }, [load]);

  const decide = async (id: string, fn: () => Promise<unknown>) => {
    setBusyId(id);
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const waiting = (stalls ?? []).filter((s) => s.status === 'pending');
  const decided = (stalls ?? []).filter((s) => s.status !== 'pending');

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={[]}>
      <ScrollView
        contentContainerClassName="gap-5 px-5 pt-3"
        contentContainerStyle={{ paddingBottom: tabClearance }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }>
        <PageHeader top="Market" accent="stalls" subtitle="Confirm new stalls, pin where stalls really are, and keep prices for vendors who don't." />

        <View className="flex-row rounded-full bg-surface p-1 ios:shadow-sm" accessibilityRole="tablist">
          {(['confirm', 'all'] as const).map((v) => (
            <Pressable key={v} onPress={() => setView(v)} accessibilityRole="tab" accessibilityState={{ selected: view === v }}
              className={'flex-1 items-center rounded-full py-2 ' + (view === v ? 'bg-brand-orange' : '')}>
              <Text className={'text-sm font-bold ' + (view === v ? 'text-ink' : 'text-muted')}>
                {v === 'confirm' ? `To confirm${waiting.length ? ` (${waiting.length})` : ''}` : 'All stalls'}
              </Text>
            </Pressable>
          ))}
        </View>

        {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}

        {view === 'all' ? (
          all === null ? (
            <Text className="text-center text-muted">Loading…</Text>
          ) : all.length === 0 ? (
            <View className="items-center gap-2">
              <Image source={require('../../../../../assets/illustrations/empty-stalls.webp')} resizeMode="contain" style={{ width: 210, height: 160 }} />
              <Text className="text-center text-base text-muted">No stalls registered in your market yet.</Text>
            </View>
          ) : (
            <View className="overflow-hidden rounded-3xl border border-line bg-surface ios:shadow-sm">
              {all.map((s, i) => (
                <Pressable key={s.id} onPress={() => router.push(`/shopkeeper/stall/${s.id}` as Href)}
                  className={'flex-row items-center gap-3 px-4 py-3.5 active:bg-surface-2 ' + (i === 0 ? '' : 'border-t border-line')}>
                  <View className="flex-1 gap-0.5">
                    <Text className="text-base font-bold text-ink">{s.name}</Text>
                    <Text className="text-xs text-muted" numberOfLines={1}>
                      {s.status === 'pending' ? 'Waiting to be confirmed · ' : ''}
                      {s.pinned_at ? '📍 Pinned' : 'Not pinned'} · {s.price_count ? `${s.price_count} price${s.price_count === 1 ? '' : 's'}` : 'No prices'}
                    </Text>
                  </View>
                  <Text className="text-xl text-faint">›</Text>
                </Pressable>
              ))}
            </View>
          )
        ) : stalls === null ? (
          <Text className="text-center text-muted">Loading…</Text>
        ) : (
          <>
            {waiting.length === 0 ? (
              <Text className="text-center text-base text-muted">No stalls waiting. New ones show here, and you&apos;ll get a notification.</Text>
            ) : (
              <View className="gap-3">
                <Text className="ml-1 text-sm font-bold text-muted">
                  Waiting for you ({waiting.length}): an agent may be at the stall now
                </Text>
                {waiting.map((s) => (
                  <Waiting
                    key={s.id}
                    stall={s}
                    busy={busyId === s.id}
                    onPhoto={setPhoto}
                    onConfirm={() => void decide(s.id, () => api.confirmStall(s.id))}
                    onPin={() => void decide(s.id, async () => api.pinStall(s.id, await pinHere()))}
                    onReject={(note) => void decide(s.id, () => api.rejectStall(s.id, note))}
                  />
                ))}
              </View>
            )}

            {decided.length > 0 ? (
              <View className="gap-2">
                <Text className="ml-1 text-sm font-bold text-muted">Decided</Text>
                <View className="overflow-hidden rounded-3xl border border-line bg-surface ios:shadow-sm">
                  {decided.map((s, i) => {
                    const d = DONE[s.status] ?? { label: s.status, tone: 'bg-sunken text-muted' };
                    return (
                      <View key={s.id} className={'flex-row items-center gap-3 px-4 py-3.5 ' + (i === 0 ? '' : 'border-t border-line')}>
                        <View className="flex-1 gap-0.5">
                          <Text className="text-base font-bold text-ink">{s.name}</Text>
                          <Text className="text-xs text-muted" numberOfLines={1}>
                            {s.decided_by ?? 'Someone'}
                            {s.decided_at ? ` · ${dayLabel(s.decided_at)} ${clockTime(s.decided_at)}` : ''}
                            {s.decision_note ? ` · ${s.decision_note}` : ''}
                          </Text>
                        </View>
                        <Text className={'overflow-hidden rounded-full px-2.5 py-0.5 text-xs font-bold ' + d.tone}>{d.label}</Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <Modal visible={!!photo} transparent animationType="fade" onRequestClose={() => setPhoto(null)}>
        <Pressable onPress={() => setPhoto(null)} className="flex-1 items-center justify-center bg-black/90 p-4">
          {photo ? <Image source={{ uri: photo }} className="h-full w-full" resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
