import { ActivityIndicator, View } from 'react-native';

import Logo from '@/components/Logo';
import { useColors } from '@/lib/theme';

/** A cream screen with the logo, for the moments between screens, so the app never flashes blank. */
export default function AppLoading() {
  const colors = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 24, backgroundColor: colors.canvas }}>
      <Logo height={56} />
      <ActivityIndicator color="#EE9A5A" />
    </View>
  );
}
