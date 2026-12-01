import { View } from 'react-native';
import { Text } from '@/components/Text';

import EarningsView from '@/components/EarningsView';
import { useAgentData } from '@/lib/agentData';
import { useColors } from '@/lib/theme';

export default function AgentEarnings() {
  const colors = useColors();
  const { summary, loaded, error } = useAgentData();
  if (!summary) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: colors.canvas }}>
        <Text style={{ textAlign: 'center', color: error ? colors.danger : colors.muted }}>{loaded && error ? error : 'Loading your earnings…'}</Text>
      </View>
    );
  }
  return (
    <EarningsView
      unit="orders"
      subtitle="Paid per completed order. You never hold customers' money: shop owners are paid directly."
      live={{
        today: summary.earnings_today,
        week: summary.earnings_week,
        total: summary.earnings_total,
        pending: summary.earnings_pending,
        count: summary.completed_orders.length,
        recent: summary.completed_orders.filter((o) => o.delivered_at).map((o) => ({ id: o.id, amount: o.agent_share, at: o.delivered_at as string })),
      }}
    />
  );
}
