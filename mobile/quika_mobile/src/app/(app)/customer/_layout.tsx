import { Redirect, Stack } from 'expo-router';

import { useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';

// The tabs live in (tabs); order details, chats and the agent application push on top of them.
export default function CustomerLayout() {
  const colors = useColors();
  const { user } = useSession();
  if (user && user.role !== 'customer') return <Redirect href="/" />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}
