import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import OrderBackdrop from '@/components/customer/OrderBackdrop';
import Logo from '@/components/Logo';
import SignOutSheet from '@/components/SignOutSheet';
import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import { type Lock } from '@/lib/home';
import { useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';

// What the hub dashboard has once it is running again: shown so the shopkeeper can see what is switched off.
const FEATURES = ['Orders at your hub', 'Hand-overs', 'Earnings'];

const LOCK = ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4'];

function LockIcon({ color }: { color?: string }) {
  const colors = useColors();
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={color ?? colors.faint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {LOCK.map((d) => (
        <Path key={d} d={d} />
      ))}
    </Svg>
  );
}

/**
 * The hub dashboard while Qyka has paused it. Everything that does real work is shown but switched off. The server refuses
 * those actions too, so this is the explanation, not the guard.
 */
export default function LockedDashboard({ lock: _lock }: { lock: Lock }) {
  const { user, signOut, refreshUser } = useSession();
  const [hint, setHint] = useState('');
  const [checking, setChecking] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const first = user?.full_name?.trim().split(/\s+/)[0];

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-12 pt-4" showsVerticalScrollIndicator={false}>
        <View className="flex-row items-center justify-between">
          <Logo height={32} />
          <View className="rounded-full bg-brand-orange/15 px-3 py-1">
            <Text className="text-xs font-bold text-brand-orange-dark">Hub</Text>
          </View>
        </View>

        <Animated.View entering={FadeInDown.duration(400)} className="gap-1">
          <Text className="text-[30px] font-extrabold leading-[36px] tracking-tight text-ink">{first ? `Hi, ${first}` : 'Welcome'}</Text>
          <Text className="text-base leading-6 text-muted">Here is where things stand.</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(400)} className="gap-3 rounded-3xl border-2 border-brand-orange/60 bg-surface p-5 ios:shadow-sm">
          <Text className="text-xl font-extrabold tracking-tight text-ink">Your hub is paused</Text>
          <Text className="text-sm leading-5 text-muted">Qyka has paused your hub for now. Contact support to find out why and to get it restored.</Text>
          <Button
            label={checking ? 'Checking…' : 'Check again'}
            disabled={checking}
            onPress={async () => {
              setChecking(true);
              await refreshUser();
              setChecking(false);
            }}
          />
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(140).duration(400)} className="gap-3">
          <Text className="ml-1 text-xs font-bold uppercase tracking-wide text-faint">Switched off for now</Text>
          <View className="flex-row flex-wrap gap-3">
            {FEATURES.map((label) => (
              <Pressable
                key={label}
                onPress={() => setHint('This is paused on your account for now.')}
                accessibilityRole="button"
                accessibilityState={{ disabled: true }}
                accessibilityLabel={`${label}, locked`}
                style={{ width: '47.5%' }}
                className="min-h-[88px] justify-between rounded-2xl border border-line bg-surface-2 p-3.5 opacity-60">
                <LockIcon />
                <Text className="text-sm font-bold text-muted">{label}</Text>
              </Pressable>
            ))}
          </View>
          {hint ? <Text className="ml-1 text-sm font-semibold text-brand-orange-dark">{hint}</Text> : null}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(200).duration(400)}>
          <Pressable
            onPress={() => setConfirmingSignOut(true)}
            accessibilityRole="button"
            className="min-h-[54px] items-center justify-center rounded-full border border-danger/30 bg-surface active:bg-red-50">
            <Text className="text-base font-semibold text-danger">Sign out</Text>
          </Pressable>
        </Animated.View>
      </ScrollView>

      <SignOutSheet
        visible={confirmingSignOut}
        onClose={() => setConfirmingSignOut(false)}
        onConfirm={() => {
          setConfirmingSignOut(false);
          signOut();
        }}
      />
    </SafeAreaView>
  );
}
