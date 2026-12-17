import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';

import AppLoading from '@/components/AppLoading';
import { Image } from '@/components/Image';
import { Text } from '@/components/Text';
import Wallpaper from '@/components/Wallpaper';
import { ART, Button, SafeAreaView } from '@/components/ui';
import { rejectedApplication } from '@/lib/home';
import { useSession } from '@/lib/session';

// Sends a rider (or someone who has applied to ride) to the rider dashboard. Anyone else signed in here, a customer or an
// agent, is told this app is for riders: they can apply to ride, or sign out and use the Qyka app.
export default function Home() {
  const router = useRouter();
  const { user, home, signOut } = useSession();
  if (!user) return <AppLoading />;
  if (home)
    return (
      <>
        <AppLoading />
        <Redirect href={home} />
      </>
    );
  const turnedDown = rejectedApplication(user, 'rider');
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <Wallpaper />
      <View className="flex-1 items-center justify-center gap-3 px-6">
        <Image source={require('../../../assets/illustrations/dispatch-rider.webp')} resizeMode="contain" style={ART.hero} />
        <Text className="text-center text-[26px] font-extrabold leading-[32px] tracking-tight text-ink">
          Qyka Rider is for <Text className="text-[26px] font-extrabold leading-[32px] tracking-tight text-brand-orange-dark">riders</Text>
        </Text>
        <Text className="max-w-[320px] text-center text-base leading-6 text-muted">
          {turnedDown
            ? "Your last application to ride wasn't approved. You can apply again."
            : 'Shopping or working as an agent? Use the Qyka app. Want to deliver orders? Apply to ride.'}
        </Text>
      </View>
      <View className="gap-3 p-6">
        <Button label="Apply to ride" onPress={() => router.push('/apply')} />
        <Button label="Sign out" variant="neutral" onPress={signOut} />
      </View>
    </SafeAreaView>
  );
}
