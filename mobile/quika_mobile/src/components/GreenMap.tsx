import { View } from 'react-native';
import { Image } from '@/components/Image';

/** The market green, as a colour class for the card that holds a GreenMap. */
export const GREEN_MAP_BG = 'bg-[#2F5236]';

/**
 * The website's green surface: the market green with the street-map drawing over it (one map stretched over the card,
 * never tiled). Drop it as the first child of a card with `overflow-hidden` and GREEN_MAP_BG; put cream text on top.
 */
export default function GreenMap() {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Image source={require('../../assets/images/map-green.jpg')} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
    </View>
  );
}
