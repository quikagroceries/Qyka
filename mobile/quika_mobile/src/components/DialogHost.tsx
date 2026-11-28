import { Modal, Pressable, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import { Text } from '@/components/Text';
import { Button } from '@/components/ui';
import { answerDialog, useCurrentDialog } from '@/lib/dialog';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';

/** Shows the app's notices and questions (see lib/dialog.ts) as a bottom sheet, one at a time. Mount once, at the root. */
export default function DialogHost() {
  const dialog = useCurrentDialog();
  const bottomPad = useSheetBottomPad();
  if (!dialog) return null;
  const close = () => answerDialog(dialog.id, false);
  return (
    <Modal key={dialog.id} visible transparent animationType="none" onRequestClose={close}>
      <Animated.View entering={FadeIn.duration(180)} className="flex-1 justify-end bg-black/40">
        <Pressable className="flex-1" onPress={close} accessibilityLabel="Close" />
        <Animated.View entering={SlideInDown.duration(280)} style={{ paddingBottom: bottomPad }} className="gap-4 rounded-t-[32px] bg-canvas px-5 pt-3">
          <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
          <View className="items-center gap-2">
            <Text className="text-center text-[24px] font-extrabold leading-[30px] tracking-tight text-ink">{dialog.title}</Text>
            {dialog.message ? <Text className="max-w-[320px] text-center text-base leading-6 text-muted">{dialog.message}</Text> : null}
          </View>
          {dialog.confirm ? (
            <View className="gap-2">
              {/* The safe choice is the big peach button; the risky one is the quieter outlined one. */}
              <Button label={dialog.dismissLabel} onPress={close} />
              <Pressable
                onPress={() => answerDialog(dialog.id, true)}
                accessibilityRole="button"
                className={'min-h-[54px] items-center justify-center rounded-full border bg-surface active:bg-sunken ' + (dialog.confirm.danger ? 'border-danger/30 active:bg-red-50' : 'border-line-strong')}
                style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
                <Text className={'text-base font-semibold ' + (dialog.confirm.danger ? 'text-danger' : 'text-ink')}>{dialog.confirm.label}</Text>
              </Pressable>
            </View>
          ) : (
            <Button label={dialog.dismissLabel} onPress={close} />
          )}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
