import { Linking, Pressable, View } from 'react-native';

import { Text } from '@/components/Text';
import { PhotoError } from '@/lib/pickPhoto';

/** The problem a photo field ran into, in the field itself: the message, and a way to Settings when access is blocked. */
export default function PhotoProblem({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  const settings = error instanceof PhotoError && error.settings;
  return (
    <View className="ml-1 flex-row flex-wrap items-center gap-x-2">
      <Text className="text-xs font-semibold text-red-700">{message}</Text>
      {settings ? (
        <Pressable onPress={() => void Linking.openSettings()} hitSlop={8} accessibilityRole="button">
          <Text className="text-xs font-bold text-brand-orange-dark underline">Open settings</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
