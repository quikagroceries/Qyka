import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Text, TEXT_GROWTH } from '@/components/Text';
import { useColors } from '@/lib/theme';

const PAD = 5;

export type Segment<T extends string> = { id: T; label: string; icon: string[]; count?: number };

/** Line icon from Lucide-style path strings. */
function Icon({ paths, color }: { paths: string[]; color: string }): ReactNode {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {paths.map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

/** A pill switch where one peach capsule springs between the options, like the tab bar's. */
export default function SegmentedToggle<T extends string>({ value, onChange, segments }: { value: T; onChange: (v: T) => void; segments: Segment<T>[] }) {
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const segW = segments.length ? Math.max(width - PAD * 2, 0) / segments.length : 0;
  const idx = Math.max(segments.findIndex((s) => s.id === value), 0);
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = withTiming(idx * segW, { duration: 150, easing: Easing.out(Easing.cubic) });
  }, [idx, segW, x]);
  const capsule = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // Four or more options don't fit side by side on a phone, so each icon sits above its label.
  const stacked = segments.length > 3;

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      className="flex-row rounded-full border border-line bg-surface"
      style={Platform.OS === 'ios' ? { padding: PAD, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } } : { padding: PAD }}>
      {segW > 0 ? <Animated.View pointerEvents="none" className="absolute rounded-full bg-brand-orange" style={[{ left: PAD, top: PAD, bottom: PAD, width: segW }, capsule]} /> : null}
      {segments.map((s) => {
        const on = s.id === value;
        return (
          <Pressable key={s.id} onPress={() => onChange(s.id)} accessibilityRole="button" accessibilityState={{ selected: on }} className={stacked ? 'flex-1 items-center justify-center gap-1 py-2.5' : 'flex-1 flex-row items-center justify-center gap-2 py-3'}>
            <Icon paths={s.icon} color={on ? colors.ink : colors.faint} />
            <Text maxFontSizeMultiplier={TEXT_GROWTH.bar} numberOfLines={1} className={'text-sm font-bold ' + (on ? 'text-ink' : 'text-muted')}>{s.label}</Text>
            {s.count ? (
              <View className={'min-w-[20px] items-center rounded-full px-1.5 py-0.5 ' + (on ? 'bg-ink' : 'bg-sunken') + (stacked ? ' absolute right-1.5 top-1' : '')}>
                <Text maxFontSizeMultiplier={TEXT_GROWTH.bar} className={'text-[11px] font-bold ' + (on ? 'text-surface' : 'text-muted')}>{s.count}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}
