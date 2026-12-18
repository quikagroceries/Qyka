import { Pressable, View } from 'react-native';

import { Text, TEXT_GROWTH } from '@/components/Text';
import { useColors } from '@/lib/theme';

export const FLOW_STEPS = [
  { key: 'list', label: 'Your list' },
  { key: 'market', label: 'Market' },
  { key: 'address', label: 'Delivery' },
  { key: 'quote', label: 'Estimate' },
] as const;
export type FlowStepKey = (typeof FLOW_STEPS)[number]['key'];


/**
 * The intro's page indicator, for the order flow: the current step is a wide ink
 * pill, finished steps are ink dots you can tap to go back, the rest are faint.
 */
export default function FlowSteps({ current, onStepClick }: { current: FlowStepKey; onStepClick: (k: FlowStepKey) => void }) {
  const colors = useColors();
  const idx = FLOW_STEPS.findIndex((s) => s.key === current);
  return (
    <View className="items-center gap-2">
      <View className="flex-row items-center" style={{ gap: 6 }}>
        {FLOW_STEPS.map((s, i) => (
          <Pressable
            key={s.key}
            disabled={i >= idx}
            hitSlop={8}
            accessibilityLabel={s.label}
            onPress={() => onStepClick(s.key)}
            style={{ width: i === idx ? 36 : 10, height: 10, borderRadius: 5, backgroundColor: i <= idx ? colors.ink : colors.ink + '33' }}
          />
        ))}
      </View>
      <Text maxFontSizeMultiplier={TEXT_GROWTH.bar} className="text-xs font-semibold text-muted">
        Step {idx + 1} of {FLOW_STEPS.length} · {FLOW_STEPS[idx].label}
      </Text>
    </View>
  );
}
