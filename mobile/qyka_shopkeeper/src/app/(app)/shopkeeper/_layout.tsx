import { Redirect, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import AppLoading from '@/components/AppLoading';
import HubSetup from '@/components/setup/HubSetup';
import LockedDashboard from '@/components/staff/LockedDashboard';
import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import { api, type HubSetup as Setup } from '@/lib/api';
import { lockFor } from '@/lib/home';
import { useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';

// Whose hub is known to be set up (for the rest of this launch), so the dashboard never flashes the loading screen again.
let setUpFor: string | null = null;

// The tabs live in (tabs); an order's page pushes on top of them, so tapping an order always opens it. A newly approved
// shopkeeper sees the setup checklist instead, until their hub is set up.
export default function ShopkeeperLayout() {
  const colors = useColors();
  const { user, home } = useSession();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [error, setError] = useState('');
  const paused = !!lockFor(user, 'shopkeeper');
  const isSetUp = !!user && setUpFor === user.id;
  const userId = user?.id;

  const load = useCallback(() => {
    if (!userId || setUpFor === userId || paused) return;
    setError('');
    api.getHubSetup()
      .then((s) => {
        if (s.done) setUpFor = userId;
        setSetup(s);
      })
      .catch((e: Error) => setError(e.message));
  }, [paused, userId]);
  // Again on coming back from adding the bank account (payouts) or the photo.
  useFocusEffect(load);

  // Only shopkeepers belong here; anyone else goes back to their own home.
  if (user && home !== '/shopkeeper') return <Redirect href="/" />;
  // A paused hub shows the same locked screen, with nothing running behind it.
  const lock = lockFor(user, 'shopkeeper');
  if (lock) return <LockedDashboard lock={lock} />;
  if (!isSetUp) {
    if (error)
      return (
        <SafeAreaView className="flex-1 bg-canvas">
          <View className="flex-1 justify-center gap-4 p-6">
            <Text className="text-2xl font-extrabold tracking-tight text-ink">We couldn&apos;t open your hub</Text>
            <Text className="text-base leading-6 text-muted">{error}</Text>
            <Button label="Try again" onPress={load} />
          </View>
        </SafeAreaView>
      );
    if (!setup) return <AppLoading />;
    if (!setup.done) return <HubSetup setup={setup} onChanged={load} />;
  }
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Screen name="(tabs)" />
    </Stack>
  );
}
