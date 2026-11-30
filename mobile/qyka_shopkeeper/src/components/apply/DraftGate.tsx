import type { ReactNode } from 'react';
import { View } from 'react-native';

import AppLoading from '@/components/AppLoading';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import type { ServerForm } from '@/lib/api';
import type { useApplicationDraft } from '@/lib/useApplicationDraft';

export type ApplicationDraft = ReturnType<typeof useApplicationDraft>;

/** Waits for the registration to be started (or picked up where it was left), and explains if it can't be. */
export default function DraftGate({ draft, onExit, children }: { draft: ApplicationDraft; onExit: () => void; children: (initial: ServerForm) => ReactNode }) {
  if (draft.status === 'loading') return <AppLoading />;
  if (draft.status === 'ready' && draft.initial) return <>{children(draft.initial)}</>;
  const sent = draft.status === 'sent';
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <OrderBackdrop />
      <View className="flex-1 justify-center gap-3 p-6">
        <Text className="text-2xl font-extrabold tracking-tight text-ink">{sent ? 'Your registration is with our team' : "We couldn't open your registration"}</Text>
        <Text className="text-base leading-6 text-muted">{sent ? "It's been sent in, so it can't be edited now. This app moves on to setting up your hub as soon as you're approved." : draft.error}</Text>
      </View>
      <View className="p-6">
        <Button label="Go back" onPress={onExit} />
      </View>
    </SafeAreaView>
  );
}
