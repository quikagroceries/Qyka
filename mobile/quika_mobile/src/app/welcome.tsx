import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, View, type ImageSourcePropType } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import Logo from '@/components/Logo';
import { SafeAreaView } from '@/components/ui';
import { useSession } from '@/lib/session';
import WelcomeBackdrop from '@/components/welcome/WelcomeBackdrop';
import { Text, useBigText } from '@/components/Text';

export type ChosenRole = 'customer' | 'agent';

const ROLES: { role: ChosenRole; title: string; blurb: string; action: string; image: ImageSourcePropType; tint: string; button: string; buttonText: string }[] = [
  {
    role: 'customer',
    title: 'I want groceries',
    blurb: 'Send your list. A real person shops the market for you and brings it home.',
    action: 'Start shopping',
    image: require('../../assets/illustrations/step-write-list.webp'),
    tint: 'bg-brand-orange/15',
    button: 'bg-brand-orange',
    buttonText: 'text-[#1A1A1A]',
  },
  {
    role: 'agent',
    title: 'I shop the market',
    blurb: 'Walk the stalls, bargain live for customers, and earn on every order.',
    action: 'Start earning',
    image: require('../../assets/illustrations/shopper-agent.webp'),
    tint: 'bg-brand-green/15',
    button: 'bg-ink',
    buttonText: 'text-surface',
  },
];

/**
 * The page is exactly one screen tall and the two cards share what's left under the heading, their pictures shrinking
 * to fit, so both choices show without scrolling. With very big text that can't fit, so the page scrolls instead.
 */
function Page({ big, children }: { big: boolean; children: ReactNode }) {
  return big ? (
    <ScrollView contentContainerClassName="gap-4 px-5 pb-6 pt-4" showsVerticalScrollIndicator={false}>
      {children}
    </ScrollView>
  ) : (
    <View className="flex-1 gap-3 px-5 pb-4 pt-2">{children}</View>
  );
}

// First screen for anyone signed out: pick how you'll use Qyka, then sign in.
export default function Welcome() {
  const router = useRouter();
  const { continueAsGuest, justSignedOut } = useSession();
  const big = useBigText();
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <WelcomeBackdrop />
      <Page big={big}>
        <Animated.View entering={FadeInUp.duration(500)} className="flex-row items-center justify-between">
          {router.canGoBack() || !justSignedOut ? (
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/intro'))} hitSlop={10} className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
              <Text className="text-2xl text-ink">‹</Text>
            </Pressable>
          ) : (
            <View className="h-11 w-11" />
          )}
          <Logo height={34} />
          <View className="h-11 w-11" />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(100).duration(500)} className="items-center gap-1">
          <Text className="text-center text-[30px] font-extrabold leading-[36px] tracking-tight text-ink">
            How will you{'\n'}
            <Text className="text-[30px] font-extrabold leading-[36px] tracking-tight text-brand-orange-dark">use Qyka?</Text>
          </Text>
          <Text className="text-center text-base leading-6 text-muted">Pick one to get started.</Text>
        </Animated.View>

        {ROLES.map((r, i) => (
          <Animated.View key={r.role} entering={FadeInDown.delay(250 + i * 120).duration(500)} className="flex-1">
            {/* With only two choices, each gets a big card: a large picture, the words, and a clear button to tap. */}
            <Pressable
              onPress={() => (r.role === 'customer' ? continueAsGuest() : router.push({ pathname: '/sign-in', params: { role: r.role } }))}
              accessibilityRole="button"
              accessibilityLabel={`${r.title}. ${r.blurb}`}
              className="flex-1 overflow-hidden rounded-[32px] border border-line bg-surface ios:shadow-sm active:bg-surface-2"
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
              {/* The picture takes whatever height is left (up to 180); with big text it keeps a fixed 140. */}
              <View className={`${big ? 'h-[140px]' : 'max-h-[180px] flex-1'} items-center justify-center py-2 ${r.tint}`}>
                <Image source={r.image} resizeMode="contain" style={{ width: '80%', height: '100%', maxWidth: 240 }} />
              </View>
              <View className="gap-1 px-5 pb-4 pt-3">
                <Text className="text-[22px] font-extrabold leading-[28px] tracking-tight text-ink">{r.title}</Text>
                <Text className="text-base leading-6 text-muted">{r.blurb}</Text>
                <View className={`mt-2 min-h-[50px] flex-row items-center justify-center gap-2 rounded-full px-6 ${r.button}`}>
                  <Text className={`text-lg font-extrabold ${r.buttonText}`}>{r.action}</Text>
                  <Text className={`text-xl font-extrabold ${r.buttonText}`}>→</Text>
                </View>
              </View>
            </Pressable>
          </Animated.View>
        ))}

        <Animated.View entering={FadeInDown.delay(650).duration(500)} className="flex-row items-center justify-center gap-1">
          <Text className="text-sm text-muted">Already have an account?</Text>
          <Pressable onPress={() => router.push('/sign-in')} hitSlop={8}>
            <Text className="text-sm font-bold text-brand-orange-dark">Sign in</Text>
          </Pressable>
        </Animated.View>
      </Page>
    </SafeAreaView>
  );
}
