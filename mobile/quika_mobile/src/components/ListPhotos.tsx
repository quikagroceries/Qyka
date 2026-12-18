import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { Image } from '@/components/Image';
import { Text } from '@/components/Text';

/**
 * Photos of a customer's handwritten list, as small pages. Tap one to see it full screen, where it can be pinched
 * to zoom (on iPhone), so small handwriting can be read.
 */
export default function ListPhotos({ photos, label = 'List photo' }: { photos: string[]; label?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (photos.length === 0) return null;
  return (
    <View className="gap-1.5">
      <View className="flex-row flex-wrap gap-3">
        {photos.map((uri, i) => (
          <Pressable key={uri} onPress={() => setOpen(uri)} accessibilityRole="imagebutton" accessibilityLabel={`${label} ${i + 1}, tap to open`}>
            <Image source={{ uri }} className="h-28 w-24 rounded-xl bg-sunken" />
          </Pressable>
        ))}
      </View>
      <Text className="text-xs text-faint">Tap a page to see it bigger.</Text>

      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <View className="flex-1 bg-black/95">
          <ScrollView
            contentContainerStyle={{ flexGrow: 1 }}
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}>
            {open ? <Image source={{ uri: open }} className="flex-1" resizeMode="contain" accessibilityLabel={label} /> : null}
          </ScrollView>
          <Pressable
            onPress={() => setOpen(null)}
            accessibilityRole="button"
            accessibilityLabel="Close"
            className="absolute bottom-12 self-center rounded-full bg-surface px-6 py-3">
            <Text className="text-base font-bold text-ink">Close</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}
