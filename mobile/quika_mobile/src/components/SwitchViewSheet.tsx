import { Modal, Pressable, View } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import { Text } from '@/components/Text';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';
import { Button, Float } from '@/components/ui';

type Target = 'customer' | 'agent';

const COPY: Record<Target, { top: string; accent: string; body: string; yes: string }> = {
  agent: {
    top: 'Switch to the',
    accent: 'agent app?',
    body: "You'll be on duty and can be given orders to shop for. You can switch back any time.",
    yes: 'Yes, switch to agent',
  },
  customer: {
    top: 'Switch to the',
    accent: 'customer app?',
    body: "You'll be shopping as a customer and won't be given new orders to shop for. Any order you're already shopping stays yours.",
    yes: 'Yes, switch to customer',
  },
};

/**
 * "Do you want to switch?" before moving between the customer and agent views, so a stray tap can't do it. The safe
 * choice (stay where you are) is the quieter button; the switch is the peach one, as the person asked for it.
 */
export default function SwitchViewSheet({
  to,
  busy = false,
  error = '',
  onClose,
  onConfirm,
}: {
  /** Which app they would move to; null keeps the sheet closed. */
  to: Target | null;
  busy?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const bottomPad = useSheetBottomPad();
  const copy = COPY[to ?? 'agent'];
  return (
    <Modal visible={to !== null} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(200)} className="flex-1 justify-end bg-black/40">
        <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Close" />
        <Animated.View entering={SlideInDown.duration(320)} style={{ paddingBottom: bottomPad }} className="gap-4 rounded-t-[32px] bg-canvas px-5 pt-3">
          <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
          <View className="items-center gap-2">
            <Float>
              <Image source={require('../../assets/illustrations/settings.webp')} resizeMode="contain" style={{ width: 130, height: 96 }} />
            </Float>
            <Text className="text-center text-[26px] font-extrabold leading-[32px] tracking-tight text-ink">
              {copy.top}
              {'\n'}
              <Text className="text-[26px] font-extrabold leading-[32px] tracking-tight text-brand-orange-dark">{copy.accent}</Text>
            </Text>
            <Text className="max-w-[310px] text-center text-base leading-6 text-muted">{copy.body}</Text>
            {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}
          </View>

          <View className="gap-2">
            <Button label={copy.yes} onPress={onConfirm} busy={busy} />
            <Pressable
              onPress={onClose}
              disabled={busy}
              accessibilityRole="button"
              className="min-h-[54px] items-center justify-center rounded-full border border-line-strong bg-surface active:bg-sunken"
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
              <Text className="text-base font-semibold text-ink">No, stay here</Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
