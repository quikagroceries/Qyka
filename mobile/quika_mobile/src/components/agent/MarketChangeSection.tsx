import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/Text';
import { Button, Field } from '@/components/ui';
import { api, type MarketChangeStatus } from '@/lib/api';
import { useMarkets } from '@/lib/catalog';

const whenLabel = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * The agent's market, and how to change it: ask here, an admin decides. One open request at a time, none while an
 * order is in progress, and a wait after each decision (the server holds the rules and says why when it refuses).
 */
export default function MarketChangeSection() {
  const { markets } = useMarkets();
  const [state, setState] = useState<MarketChangeStatus | null>(null);
  const [asking, setAsking] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    api.marketChangeStatus()
      .then((s) => {
        if (!alive) return;
        setState(s);
        setLoadError('');
      })
      .catch((e: Error) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [attempt]);

  if (!state) {
    return loadError ? (
      <View className="gap-1.5">
        <Text className="text-sm text-muted">We couldn’t load your market options. {loadError}</Text>
        <Pressable onPress={() => { setLoadError(''); setAttempt((n) => n + 1); }} hitSlop={8} accessibilityRole="button">
          <Text className="text-sm font-bold text-brand-orange-dark">Try again</Text>
        </Pressable>
      </View>
    ) : null;
  }
  const options = markets.filter((m) => m.id !== state.current_market?.id);

  const run = async (fn: () => Promise<MarketChangeStatus>) => {
    setBusy(true);
    setError('');
    try {
      setState(await fn());
      setAsking(false);
      setTarget(null);
      setReason('');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <View className="gap-2">
      {state.open_request ? (
        <View className="gap-2 rounded-2xl bg-brand-orange/10 p-3.5">
          <Text className="text-sm font-bold text-ink">Request sent: {state.open_request.to_market?.name ?? 'another market'}</Text>
          <Text className="text-sm leading-5 text-muted">Our team will review it and you will get a notification. Your reason: “{state.open_request.reason}”</Text>
          <Pressable onPress={() => run(() => api.cancelMarketChange(state.open_request!.id))} disabled={busy} hitSlop={8} accessibilityRole="button">
            <Text className="text-sm font-bold text-brand-orange-dark">{busy ? 'Cancelling…' : 'Cancel this request'}</Text>
          </Pressable>
        </View>
      ) : asking ? (
        <View className="gap-3 rounded-2xl border border-line bg-surface p-3.5">
          <Text className="text-sm font-bold text-ink">Which market do you want to move to?</Text>
          <View className="gap-1.5">
            {options.map((m) => {
              const on = target === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => { setTarget(m.id); setError(''); }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  className={'flex-row items-center justify-between rounded-full border px-4 py-3 ' + (on ? 'border-brand-orange bg-brand-orange/10' : 'border-line bg-surface')}>
                  <Text className={'text-base ' + (on ? 'font-bold text-ink' : 'text-ink')}>{m.name}</Text>
                  {on ? <Text className="text-base font-bold text-brand-orange-dark">✓</Text> : null}
                </Pressable>
              );
            })}
          </View>
          <Field value={reason} onChangeText={(t) => { setReason(t); setError(''); }} placeholder="Why do you want to move? (e.g. I moved closer to this market)" multiline maxLength={500} style={{ minHeight: 84, textAlignVertical: 'top' }} />
          <Button label="Send request" busy={busy} disabled={!target || reason.trim().length < 5} onPress={() => run(() => api.requestMarketChange(target!, reason.trim()))} />
          <Pressable onPress={() => { setAsking(false); setError(''); }} hitSlop={8} className="items-center py-1">
            <Text className="text-sm font-bold text-brand-orange-dark">Cancel</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {state.last_decision?.status === 'declined' ? (
            <Text className="ml-2 text-xs leading-4 text-muted">
              Your last request ({state.last_decision.to_market?.name ?? 'another market'}) was declined{state.last_decision.decision_note ? `: ${state.last_decision.decision_note}` : '.'}
            </Text>
          ) : state.last_decision?.status === 'approved' ? (
            <Text className="ml-2 text-xs leading-4 text-muted">Your move to {state.last_decision.to_market?.name} was approved on {whenLabel(state.last_decision.decided_at)}.</Text>
          ) : null}
          <Button label="Request a market change" variant="outline" disabled={!state.can_request} onPress={() => setAsking(true)} />
          <Text className="ml-2 text-xs leading-4 text-faint">
            {state.blocked_reason ?? `Our team reviews each request. After a decision you can ask again in ${state.cooldown_days} days.`}
          </Text>
        </>
      )}
      {error ? <Text className="ml-2 text-xs font-semibold text-red-700">{error}</Text> : null}
    </View>
  );
}
