import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { Text } from '@/components/Text';

import AppLoading from '@/components/AppLoading';
import { Button, SafeAreaView } from '@/components/ui';
import { useSession } from '@/lib/session';

// Sends each person to the app they work in: their job, a locked dashboard for a job they've applied for, or the customer app.
// Roles that work in another app (admins on the admin website, hub shopkeepers in Qyka Hub, riders in Qyka Rider) get a pointer there.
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
        <Text className="text-base text-muted">Signed in as {user.role}.</Text>
        <Text className="text-base text-muted">{user.role === 'admin' ? 'Admins use the admin website.' : user.role === 'shopkeeper' ? 'Hub shopkeepers use the Qyka Hub app.' : user.role === 'rider' ? 'Riders use the Qyka Rider app.' : ''}</Text>
      </View>
      <View className="p-6">
        <Button label="Sign out" variant="neutral" onPress={signOut} />
      </View>
    </SafeAreaView>
  );
}
