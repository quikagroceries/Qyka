import { Redirect, Stack } from 'expo-router';

import LockedDashboard from '@/components/staff/LockedDashboard';
import { lockFor } from '@/lib/home';
import { useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';

// The tabs live in (tabs); order details and chats push on top of them. Someone who has applied (or been paused) sees a
// locked dashboard instead: the real screens never mount, so nothing asks the server for agent-only things.
export default function AgentLayout() {
  const colors = useColors();
  const { user, home } = useSession();
  if (user && home !== '/agent') return <Redirect href="/" />;
  const lock = lockFor(user, 'agent');
  if (lock) return <LockedDashboard lock={lock} />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}
