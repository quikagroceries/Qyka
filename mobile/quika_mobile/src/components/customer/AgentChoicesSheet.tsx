import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import AgentProfileSheet from '@/components/customer/AgentProfileSheet';
import { Text } from '@/components/Text';
import { Avatar, Button } from '@/components/ui';
import { api, type AgentProfile } from '@/lib/api';
import { errMsg } from '@/lib/format';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';

/**
 * "See another" has shown every free agent, so the customer picks one of them here.
 * Each row has the real rating and orders done; tapping it opens the full profile.
 */
export default function AgentChoicesSheet({
  orderId,
  visible,
  onClose,
  onChosen,
}: {
  orderId: string;
  visible: boolean;
  onClose: () => void;
  onChosen: () => void;
}) {
  const bottomPad = useSheetBottomPad();
  const { height } = useWindowDimensions();
  const [agents, setAgents] = useState<AgentProfile[] | null>(null);
  const [open, setOpen] = useState<AgentProfile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    api
      .agentChoices(orderId)
      .then((a) => {
        if (!alive) return;
        setProblem('');
        setAgents(a);
      })
      .catch((e) => alive && setProblem(errMsg(e)));
    return () => {
      alive = false;
    };
  }, [visible, orderId]);

  const close = () => {
    setAgents(null);
    setProblem('');
    onClose();
  };

  const choose = async (a: AgentProfile) => {
    setBusy(a.id);
    setProblem('');
    try {
      await api.chooseAgent(orderId, a.id);
      setAgents(null);
      onChosen();
    } catch (e) {
      setProblem(errMsg(e));
      // Someone may have just taken them: show who is still free.
      api.agentChoices(orderId).then(setAgents).catch(() => undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Modal visible={visible && !open} transparent animationType="none" onRequestClose={close}>
        <Animated.View entering={FadeIn.duration(200)} className="flex-1 justify-end bg-black/40">
          <Pressable className="flex-1" onPress={close} accessibilityLabel="Close" />
          <Animated.View entering={SlideInDown.duration(320)} style={{ paddingBottom: bottomPad }} className="rounded-t-[32px] bg-canvas px-5 pt-3">
            <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
            <Text className="mt-4 text-xl font-extrabold text-ink">Pick your agent</Text>
            <Text className="mt-1 text-sm text-muted">{"You've seen everyone free right now. Tap an agent to see their profile."}</Text>
            {problem ? <Text className="mt-2 text-sm font-semibold text-red-700">{problem}</Text> : null}

            <ScrollView style={{ maxHeight: height * 0.6 }} contentContainerClassName="gap-2 py-4" showsVerticalScrollIndicator={false}>
              {agents === null && !problem ? <ActivityIndicator className="py-6" /> : null}
              {agents?.length === 0 ? <Text className="py-4 text-sm text-faint">{"Nobody is free any more. Close this and we'll show your options."}</Text> : null}
              {agents?.map((a) => (
                <Pressable
                  key={a.id}
                  onPress={() => setOpen(a)}
                  accessibilityRole="button"
                  accessibilityLabel={`See ${a.full_name || 'agent'}'s profile`}
                  className="flex-row items-center gap-3 rounded-3xl border border-line bg-surface p-3 active:bg-sunken"
                >
                  <Avatar uri={a.avatar_url} name={a.full_name} className="h-12 w-12" />
                  <View className="flex-1">
                    <Text className="font-semibold text-ink">
                      {a.full_name || 'Unnamed agent'}
                      {a.verified ? <Text className="text-brand-army"> ✓</Text> : null}
                    </Text>
                    <Text className="text-xs text-muted">
                      {a.rating != null ? `★ ${a.rating.toFixed(1)} (${a.rating_count})` : 'New agent'} · {a.orders_completed ?? 0} orders
                    </Text>
                  </View>
                  <Button label="Choose" className="px-4" disabled={!!busy} onPress={() => void choose(a)} />
                </Pressable>
              ))}
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </Modal>

      <AgentProfileSheet
        person={open}
        visible={!!open}
        onClose={() => setOpen(null)}
        onChoose={open ? () => void choose(open) : undefined}
      />
    </>
  );
}
