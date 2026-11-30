import { Redirect } from 'expo-router';
import { View } from 'react-native';

import AppLoading from '@/components/AppLoading';
import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import { useSession } from '@/lib/session';

// Sends a shopkeeper to their hub. Anyone else who signs in here (a customer, an agent, a rider) is told this app is only
// for hubs: their own work lives in the Qyka app.
export default function Home() {
  const { user, home, signOut } = useSession();
  if (!user) return <AppLoading />;
  if (home)
    return (
      <>
        <AppLoading />
        <Redirect href={home} />
      </>
    );
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 justify-center gap-2 p-6">
        <Text className="text-3xl font-extrabold text-ink">Hi{user.full_name ? `, ${user.full_name}` : ''}</Text>
        <Text className="text-base leading-6 text-muted">
          This app is for Qyka market hub shopkeepers, and this account doesn&apos;t run a hub. To shop, or to work as an agent or rider, use the Qyka app.
        </Text>
      </View>
      <View className="p-6">
        <Button label="Sign out" variant="neutral" onPress={signOut} />
      </View>
    </SafeAreaView>
  );
}
