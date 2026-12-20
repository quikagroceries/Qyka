import { useRef, useState, type ComponentRef } from 'react';
import { Image, View } from 'react-native';

import { useTheme } from '@/lib/theme';

const TILE = require('../../assets/images/wallpaper.png');
/** One tile's height in points, from the image itself. */
const TILE_H = Image.resolveAssetSource(TILE)?.height || 203;

/**
 * The app's wallpaper, like a WhatsApp chat background: the market pattern from the website's early access
 * section (baskets, scales, umbrellas, produce, delivery bikes), tiled very faintly behind the whole screen.
 * The tile holds only the drawings' outlines, so it takes the theme's colour: soft brown by day, cream at night.
 *
 * Every copy lines its tiles up with the top of the phone's screen, so the top bar's wallpaper and the screen's
 * below it join without a seam.
 */
export default function Wallpaper() {
  const { scheme } = useTheme();
  const night = scheme === 'dark';
  const box = useRef<ComponentRef<typeof View>>(null);
  const [shift, setShift] = useState(0);
  return (
    <View
      ref={box}
      onLayout={() => box.current?.measureInWindow((_x, y) => setShift(((y % TILE_H) + TILE_H) % TILE_H))}
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' }}>
      {/* Shifted up by `shift` so the tiles start at a multiple of the tile height from the screen's top. iPhone only
          repeats an image that has an explicit size, so the image fills this box at 100%. */}
      <View style={{ position: 'absolute', top: -shift, left: 0, right: 0, bottom: 0 }}>
        <Image source={TILE} resizeMode="repeat" style={{ width: '100%', height: '100%', tintColor: night ? '#F4EDE1' : '#B8683A', opacity: night ? 0.06 : 0.12 }} />
      </View>
    </View>
  );
}
