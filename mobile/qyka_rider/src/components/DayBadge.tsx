import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/Text';
import { useTheme, type Phase } from '@/lib/theme';

const ICON: Record<Phase, string[]> = {
  morning: ['M12 2v2', 'M4.9 7.1l1.4 1.4', 'M2 14h2', 'M20 14h2', 'M17.7 8.5l1.4-1.4', 'M8 18a4 4 0 0 1 8 0', 'M3 22h18'],
  day: ['M12 3v2', 'M12 19v2', 'M5.6 5.6l1.4 1.4', 'M17 17l1.4 1.4', 'M3 12h2', 'M19 12h2', 'M5.6 18.4 7 17', 'M17 7l1.4-1.4', 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  evening: ['M12 10V2', 'M4.9 10.1l1.4 1.4', 'M2 18h2', 'M20 18h2', 'M17.7 11.5l1.4-1.4', 'M8 22a4 4 0 0 1 8 0', 'M16 6l-4 4-4-4'],
  night: ['M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z'],
};
const LABEL: Record<Phase, string> = { morning: 'Morning', day: 'Daytime', evening: 'Evening', night: 'Night' };

/** In adaptive mode, a small badge saying which part of the day the app is dressed for. Nothing otherwise. */
export default function DayBadge() {
  const { mode, phase, colors } = useTheme();
  if (mode !== 'adaptive') return null;
  return (
    <View accessibilityLabel={LABEL[phase]} className="flex-row items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1">
      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={colors['brand-orange-dark']} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {ICON[phase].map((d) => (
          <Path key={d} d={d} />
        ))}
      </Svg>
      <Text className="text-xs font-bold text-muted">{LABEL[phase]}</Text>
    </View>
  );
}
