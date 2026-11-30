import { View } from 'react-native';

import SlideUp from '@/components/splash/SlideUp';
import { Text } from '@/components/Text';

export default function Tagline() {
  return (
    <View style={{ position: 'absolute', bottom: 72, left: 0, right: 0, alignItems: 'center' }}>
      <SlideUp delay={1450} distance={18}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text className="font-display text-[20px] tracking-tight text-ink">Your stall.</Text>
          <View style={{ backgroundColor: '#1A1A1A', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 3 }}>
            <Text className="font-display text-[20px] tracking-tight text-white">Qyka&apos;s hub.</Text>
          </View>
        </View>
      </SlideUp>
    </View>
  );
}
