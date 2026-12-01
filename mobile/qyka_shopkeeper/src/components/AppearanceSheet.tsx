import { Modal, Pressable, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import { Text } from '@/components/Text';
import { THEME_MODES, useTheme } from '@/lib/theme';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';

/** Bottom sheet for how the app looks: follow the phone, always light, always dark, or adaptive (changes with the day). */
export default function AppearanceSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const bottomPad = useSheetBottomPad();
  const { mode, setMode } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(200)} className="flex-1 justify-end bg-black/40">
        <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Close" />
        <Animated.View entering={SlideInDown.duration(320)} style={{ paddingBottom: bottomPad }} className="gap-4 rounded-t-[32px] bg-canvas px-5 pt-3">
          <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
          <View className="items-center gap-1">
            <Text className="text-2xl font-extrabold tracking-tight text-ink">Appearance</Text>
            <Text className="text-center text-sm text-muted">Adaptive follows the day: fresh in the morning, golden in the evening, dark at night.</Text>
          </View>

          <View className="gap-2.5">
            {THEME_MODES.map((t) => {
              const on = mode === t.mode;
              return (
                <Pressable
                  key={t.mode}
                  onPress={() => {
                    setMode(t.mode);
                    onClose();
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  className={'flex-row items-center justify-between rounded-3xl border-2 px-5 py-4 active:opacity-80 ' + (on ? 'border-brand-orange bg-brand-orange/10' : 'border-line bg-surface')}>
                  <View className="flex-1 pr-3">
                    <Text className="text-xl font-extrabold text-ink">{t.title}</Text>
                    <Text className="text-sm text-muted">{t.description}</Text>
                  </View>
                  <View className={'h-7 w-7 items-center justify-center rounded-full border-2 ' + (on ? 'border-brand-orange-dark bg-brand-orange-dark' : 'border-line-strong')}>
                    {on ? <Text className="text-sm font-extrabold text-canvas">✓</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>

          <Pressable onPress={onClose} hitSlop={8} className="items-center py-1">
            <Text className="text-sm font-bold text-brand-orange-dark">Cancel</Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
