import { Image as RNImage, type ImageProps } from 'react-native';

import { NIGHT_ART } from '@/lib/nightArt';
import { useTheme } from '@/lib/theme';

/**
 * React Native's Image, but on a dark screen an illustration shows its night copy (cream outlines instead of black, see
 * lib/nightArt.ts) so the line art stays visible. Photos, avatars and anything else pass straight through.
 */
export function Image(props: ImageProps) {
  const { scheme } = useTheme();
  const night = scheme === 'dark' && typeof props.source === 'number' ? NIGHT_ART.get(props.source) : undefined;
  return <RNImage {...props} source={night ?? props.source} />;
}
