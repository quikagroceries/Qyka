import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import type { Errors } from '@/components/agent/GuarantorSection';
import type { ErrorTable } from '@/components/agent/serverErrors';
import { Text } from '@/components/Text';
import { openApplication } from '@/lib/home';
import { useSession } from '@/lib/session';

/** What each part of a registration is called, by the server's key: for the "things to fix" lists. */
export const FIX_LABELS: Record<string, string> = {
  full_name: 'Full name', email: 'Email', address: 'Home address', address_proof: 'Proof of address photo',
  nin: 'NIN', id_document: 'ID photo', selfie: 'Selfie', market_id: 'Market',
  emergency_name: 'Emergency contact name', emergency_phone: 'Emergency contact phone',
  vehicle: 'Vehicle type', plate: 'Plate number', licence_number: 'Licence number', licence_photo: "Driver's licence photo",
  papers_photo: 'Vehicle papers photo', vehicle_photos: 'Vehicle photos', areas: 'Delivery areas',
  bank: 'Bank', account_number: 'Account number', account_name: 'Account name',
  ...Object.fromEntries(
    [1, 2].flatMap((i) => [
      [`g${i}_name`, `Guarantor ${i}: name`], [`g${i}_phone`, `Guarantor ${i}: phone`], [`g${i}_relationship`, `Guarantor ${i}: relationship`],
      [`g${i}_address`, `Guarantor ${i}: address`], [`g${i}_address_proof`, `Guarantor ${i}: proof of address`],
    ]),
  ),
};
export const fixLabel = (key: string) => FIX_LABELS[key] ?? 'Something on your form';

// A form value by the form's own key; guarantor keys look like g1Name / g1Bill.
function valueOf(f: Record<string, unknown>, key: string): unknown {
  const g = /^(g[12])(\w+)$/.exec(key);
  if (g && f[g[1]] && typeof f[g[1]] === 'object') {
    const part = g[2] === 'Bill' ? 'billPhoto' : g[2][0].toLowerCase() + g[2].slice(1);
    return (f[g[1]] as Record<string, unknown>)[part];
  }
  return f[key];
}
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export type FixItem = { serverKey: string; formKey: string; step: number; reason: string; fixed: boolean };

/**
 * When our team sent this registration back, the exact parts they pointed at: each shows its reason on the field
 * itself until it has been changed, and the form opens on the step of the one tapped (?fix=key) or the first one.
 */
export function useSentBack<F extends object>(kind: 'agent' | 'rider', table: ErrorTable, start: F, now: F) {
  const { user } = useSession();
  const { fix } = useLocalSearchParams<{ fix?: string }>();
  const app = openApplication(user, kind);
  const sentBack = app?.status === 'changes_requested';
  const flags = sentBack ? app?.flags ?? null : null;

  const items: FixItem[] = useMemo(
    () =>
      Object.entries(flags ?? {})
        .filter(([k]) => table[k])
        .map(([serverKey, reason]) => {
          const [formKey, step] = table[serverKey];
          return { serverKey, formKey, step, reason, fixed: !same(valueOf(start as Record<string, unknown>, formKey), valueOf(now as Record<string, unknown>, formKey)) };
        })
        .sort((a, b) => a.step - b.step),
    [flags, table, start, now],
  );

  // Shown on each field still unchanged, in our team's words.
  const errors: Errors = {};
  for (const it of items) if (!it.fixed) errors[it.formKey] = it.reason;

  const opened: number = (fix ? table[fix]?.[1] : undefined) ?? items[0]?.step ?? 0;
  return { items, errors, note: sentBack ? app?.review_note ?? null : null, firstStep: opened };
}

/** The list at the top of the form: what to fix, ticked off as each one changes. Tapping one goes to its step. */
export function FixList({ items, note, onGo }: { items: FixItem[]; note: string | null; onGo: (step: number) => void }) {
  if (items.length === 0 && !note) return null;
  const left = items.filter((i) => !i.fixed).length;
  return (
    <View className="gap-2 rounded-3xl border-2 border-brand-orange/60 bg-surface p-4">
      <Text className="text-base font-extrabold text-ink">
        {items.length === 0 ? 'Our team asked you to fix something' : left === 0 ? 'All fixed. Send it in again on the last step.' : `${left} thing${left === 1 ? '' : 's'} to fix`}
      </Text>
      {items.map((it) => (
        <Pressable
          key={it.serverKey}
          onPress={() => onGo(it.step)}
          accessibilityRole="button"
          accessibilityLabel={`${fixLabel(it.serverKey)}: ${it.fixed ? 'changed' : it.reason}. Go to it`}
          className="flex-row items-start gap-3 rounded-2xl bg-sunken px-3 py-2.5 active:opacity-70"
        >
          <View className={'mt-0.5 h-5 w-5 items-center justify-center rounded-full ' + (it.fixed ? 'bg-green-600' : 'bg-brand-orange')}>
            <Text className="text-xs font-extrabold text-white">{it.fixed ? '✓' : '!'}</Text>
          </View>
          <View className="flex-1">
            <Text className={'text-sm font-bold ' + (it.fixed ? 'text-muted line-through' : 'text-ink')}>{fixLabel(it.serverKey)}</Text>
            {!it.fixed ? <Text className="text-sm text-muted">{it.reason}</Text> : null}
          </View>
          {!it.fixed ? <Text className="text-lg text-brand-orange-dark">›</Text> : null}
        </Pressable>
      ))}
      {note ? <Text className="text-sm leading-5 text-muted">{items.length ? `Also: ${note}` : note}</Text> : null}
    </View>
  );
}
