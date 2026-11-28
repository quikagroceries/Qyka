import { Redirect, Stack } from 'expo-router';

import LockedDashboard from '@/components/staff/LockedDashboard';
import { lockFor } from '@/lib/home';
import { useSession } from '@/lib/session';

// The tabs live in (tabs); an order's page pushes on top of them, so tapping an order always opens it.
export default function ShopkeeperLayout() {
  const { user, home } = useSession();
  // Only shopkeepers belong here; anyone else goes back to their own home.
  if (user && home !== '/shopkeeper') return <Redirect href="/" />;
  // A paused hub shows the same locked screen, with nothing running behind it.
  const lock = lockFor(user, 'shopkeeper');
  if (lock) return <LockedDashboard lock={lock} />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#F0ECE0' } }}>
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}
