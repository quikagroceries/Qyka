import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Text } from '@/components/Text';
import { api } from '@/lib/api';

type Row = { slot: number; status: 'to_call' | 'confirmed' | 'declined' | 'unreachable'; attempts: number };

const WORDS: Record<Row['status'], { text: string; tone: string }> = {
  to_call: { text: 'We’ll call them soon', tone: 'text-muted' },
  confirmed: { text: 'Confirmed ✓', tone: 'text-brand-army' },
  unreachable: { text: 'We couldn’t reach them yet', tone: 'text-brand-orange-dark' },
  declined: { text: 'Couldn’t confirm', tone: 'text-red-700' },
};

/** Where the phone calls to the applicant's two guarantors stand. Statuses only: nothing about what was said. */
export default function GuarantorProgress({ applicationId }: { applicationId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    let alive = true;
    api.guarantorStatus(applicationId).then((r) => alive && setRows(r.guarantors)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [applicationId]);
  if (!rows?.length) return null;
  const needsAttention = rows.some((r) => r.status === 'unreachable' || r.status === 'declined');
  return (
    <View className="gap-1.5 rounded-2xl bg-sunken-2 p-3">
      <Text className="text-xs font-bold uppercase tracking-wide text-faint">Your guarantors</Text>
      {rows.map((r) => (
        <View key={r.slot} className="flex-row items-center justify-between">
          <Text className="text-sm font-semibold text-ink">Guarantor {r.slot}</Text>
          <Text className={'text-sm font-semibold ' + WORDS[r.status].tone}>{WORDS[r.status].text}</Text>
        </View>
      ))}
      {needsAttention ? <Text className="text-xs leading-4 text-muted">Let them know we’ll be calling from Qyka. If we still can’t confirm them, we’ll ask you for another guarantor.</Text> : null}
    </View>
  );
}
