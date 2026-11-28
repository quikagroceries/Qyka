import { Modal, Pressable, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/Text';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';

const CAMERA = ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z', 'M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'];
const IMAGE = ['M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z', 'M9 9.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z', 'm21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21'];

function Choice({ icon, label, hint, onPress }: { icon: string[]; label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="flex-row items-center gap-4 rounded-3xl border border-line bg-surface px-4 py-3.5 active:bg-sunken"
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View className="h-11 w-11 items-center justify-center rounded-2xl bg-brand-orange/15">
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#D9702F" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          {icon.map((d) => (
            <Path key={d} d={d} />
          ))}
        </Svg>
      </View>
      <View className="flex-1">
        <Text className="text-base font-bold text-ink">{label}</Text>
        <Text className="text-xs text-muted">{hint}</Text>
      </View>
      <Text className="text-2xl text-brand-orange-dark">›</Text>
    </Pressable>
  );
}

/** "Send a photo": take one now or choose from the phone, as a sheet in the app's own style (not a system alert box). */
export default function PhotoSourceSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (source: 'camera' | 'library') => void }) {
  const bottomPad = useSheetBottomPad();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View entering={FadeIn.duration(200)} className="flex-1 justify-end bg-black/40">
        <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Close" />
        <Animated.View entering={SlideInDown.duration(320)} style={{ paddingBottom: bottomPad }} className="gap-3 rounded-t-[32px] bg-canvas px-5 pt-3">
          <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
          <Text className="text-center text-[22px] font-extrabold tracking-tight text-ink">
            Send a <Text className="text-[22px] font-extrabold tracking-tight text-brand-orange-dark">photo</Text>
          </Text>
          <Choice icon={CAMERA} label="Take a photo" hint="Open the camera now" onPress={() => onPick('camera')} />
          <Choice icon={IMAGE} label="Choose from library" hint="Pick one you already have" onPress={() => onPick('library')} />
          <Pressable onPress={onClose} hitSlop={8} className="items-center py-2">
            <Text className="text-sm font-bold text-brand-orange-dark">Cancel</Text>
          </Pressable>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
