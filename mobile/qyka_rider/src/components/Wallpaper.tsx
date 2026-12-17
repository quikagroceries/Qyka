import { Image, View } from 'react-native';

import { useTheme } from '@/lib/theme';

/**
 * The app's wallpaper, like a WhatsApp chat background: the market pattern from the website's early access
 * section (baskets, scales, umbrellas, produce, delivery bikes), tiled very faintly behind the whole screen.
 * The tile holds only the drawings' outlines, so it takes the theme's colour: soft brown by day, cream at night.
 */
export default function Wallpaper() {
  const { scheme } = useTheme();
  const night = scheme === 'dark';
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Image
        source={require('../../assets/images/wallpaper.png')}
        resizeMode="repeat"
        style={{ width: '100%', height: '100%', tintColor: night ? '#F4EDE1' : '#B8683A', opacity: night ? 0.06 : 0.12 }}
      />
    </View>
  );
}
