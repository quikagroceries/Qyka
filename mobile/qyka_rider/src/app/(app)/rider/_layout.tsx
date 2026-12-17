import { Redirect } from 'expo-router';

import LockedDashboard from '@/components/staff/LockedDashboard';
import { lockFor } from '@/lib/home';
import { useRiderSync } from '@/lib/riderStore';
import { ICONS, Tabs, tabIcon, renderTabBar, tabScreenOptions } from '@/lib/tabs';
import { useSession } from '@/lib/session';

export default function RiderLayout() {
  const { user, home } = useSession();
  // Only riders belong here; anyone else goes back to their own home.
  if (user && home !== '/rider') return <Redirect href="/" />;
  // Applied but not approved yet (or paused): a locked dashboard, and none of the rider screens (or their polling) start.
  const lock = lockFor(user, 'rider');
  if (lock) return <LockedDashboard lock={lock} />;
  return <RiderTabs />;
}

function RiderTabs() {
  // The rider's jobs are asked for again every few seconds while they are in the app.
  useRiderSync(5000);
  return (
    <Tabs screenOptions={tabScreenOptions} tabBar={renderTabBar}>
      <Tabs.Screen name="index" options={{ title: 'Jobs', tabBarIcon: tabIcon(ICONS.jobs) }} />
      <Tabs.Screen name="earnings" options={{ title: 'Earnings', tabBarIcon: tabIcon(ICONS.earnings) }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: tabIcon(ICONS.account) }} />
    </Tabs>
  );
}
