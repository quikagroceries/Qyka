import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import MarketChangeSection from '@/components/agent/MarketChangeSection';
import { Text } from '@/components/Text';

/** The agent's market and the way to ask for a different one: tap "Assigned market" on the Account screen. */
export default function MarketSheet({ visible, onClose, current }: { visible: boolean; onClose: () => void; current: string | null }) {
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <Animated.View entering={FadeIn.duration(200)} className="flex-1 justify-end bg-black/40">
          <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Close" />
          <Animated.View entering={SlideInDown.duration(320)} className="gap-4 rounded-t-[32px] bg-canvas px-5 pb-10 pt-3">
            <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
            {visible ? (
              <ScrollView style={{ maxHeight: height * 0.78 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View className="gap-4">
                  <View className="items-center gap-1">
                    <Text className="text-2xl font-extrabold tracking-tight text-ink">
                      Your <Text className="text-2xl font-extrabold tracking-tight text-brand-orange-dark">market</Text>
                    </Text>
                    <Text className="text-center text-sm text-muted">{current ? `You shop at ${current}.` : 'The market you shop at.'}</Text>
                  </View>
                  <MarketChangeSection />
                  <Pressable onPress={onClose} hitSlop={8} className="items-center py-2">
                    <Text className="text-sm font-bold text-brand-orange-dark">Close</Text>
                  </Pressable>
                </View>
              </ScrollView>
            ) : null}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
