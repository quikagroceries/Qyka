import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';

import { Text } from '@/components/Text';
import { Button } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

// Asked once per launch at most: after an answer (or "not now"), it stays away.
let answered = false;

/**
 * "Get updates on WhatsApp?" Meta only lets Qyka message people who said yes, so this asks once, on an order that's
 * under way, until they answer. Their choice can be changed later in Notifications.
 */
export default function WhatsAppOptIn() {
  const { user } = useSession();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState('');
  const phone = user?.phone;

  useEffect(() => {
    if (answered || !phone) return;
    let alive = true;
    api
      .notificationPrefs()
      .then((p) => alive && setAsk(p.whatsapp === null))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [phone]);

  if (!ask || !phone) return null;

  const choose = async (yes: boolean) => {
    setBusy(yes ? 'yes' : 'no');
    setError('');
    try {
      await api.setNotificationPrefs({ whatsapp: yes });
      answered = true;
      setAsk(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Animated.View entering={FadeInDown.duration(400)} exiting={FadeOut.duration(200)} className="gap-3 rounded-3xl border border-brand-green/40 bg-brand-green/10 p-5">
      <View className="gap-1">
        <Text className="text-lg font-extrabold text-ink">Get order updates on WhatsApp?</Text>
        <Text className="text-sm leading-5 text-muted">
          We&apos;ll message {phone} when your agent needs an answer, when it&apos;s time to pay, and when your order is on the way. You can stop anytime in Notifications.
        </Text>
      </View>
      {error ? <Text className="text-sm font-semibold text-red-700">{error}</Text> : null}
      <View className="flex-row gap-2">
        <Button label="Yes please" className="flex-1" busy={busy === 'yes'} disabled={!!busy} onPress={() => void choose(true)} />
        <Button label="No thanks" variant="neutral" className="flex-1" busy={busy === 'no'} disabled={!!busy} onPress={() => void choose(false)} />
      </View>
    </Animated.View>
  );
}
