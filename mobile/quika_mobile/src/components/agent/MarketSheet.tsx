import { useEffect, useRef, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import MarketChangeSection from '@/components/agent/MarketChangeSection';
import { Text } from '@/components/Text';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';
import { useSheetSpace } from '@/lib/useSheetSpace';

/** The agent's market and the way to ask for a different one: tap "Assigned market" on the Account screen. */
export default function MarketSheet({ visible, onClose, current }: { visible: boolean; onClose: () => void; current: string | null }) {
  const bottomPad = useSheetBottomPad();
  const { keyboard, maxHeight, onLayout } = useSheetSpace();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // When the keyboard opens, show the end of the form (the reason box and the Send button) above it.
  useEffect(() => {
    if (keyboard > 0) setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 80);
  }, [keyboard]);
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} onLayout={onLayout} className="flex-1">
        <Animated.View entering={FadeIn.duration(200)} className="flex-1 justify-end bg-black/40">
          <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Close" />
          <Animated.View entering={SlideInDown.duration(320)} style={{ paddingBottom: bottomPad }} className="gap-4 rounded-t-[32px] bg-canvas px-5 pt-3">
            <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
            {visible ? (
              <ScrollView ref={scroll} style={{ maxHeight }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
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
