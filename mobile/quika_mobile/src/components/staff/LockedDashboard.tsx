import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import OrderBackdrop from '@/components/customer/OrderBackdrop';
import Logo from '@/components/Logo';
import GuarantorProgress from '@/components/staff/GuarantorProgress';
import SignOutSheet from '@/components/SignOutSheet';
import SwitchViewSheet from '@/components/SwitchViewSheet';
import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import { hasActiveRole, type Lock, type StaffRole } from '@/lib/home';
import { useSession } from '@/lib/session';
import { openWhatsApp } from '@/lib/whatsapp';
import { useColors } from '@/lib/theme';

const TITLE: Record<StaffRole, string> = { agent: 'Agent', rider: 'Rider' };

// What each job's dashboard will have once it is unlocked: shown now so people can see what they're working towards.
const FEATURES: Record<StaffRole, string[]> = {
  agent: ['Go on duty', 'Orders to shop', 'Earnings', 'Messages'],
  rider: ['Open jobs', 'My deliveries', 'Earnings', 'Payouts'],
};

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

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/**
 * A job's dashboard before the person may use it: they applied and are waiting (or still filling in the form, or were asked
 * to fix something), or Qyka has paused the role. Everything that does real work is shown but switched off. The server
 * refuses those actions too, so this is the explanation, not the guard.
 */
export default function LockedDashboard({ lock }: { lock: Lock }) {
  const router = useRouter();
  const { user, signOut, setPreferCustomer, refreshUser } = useSession();
  const [hint, setHint] = useState('');
  const [checking, setChecking] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [confirmingCustomer, setConfirmingCustomer] = useState(false);
  const canShop = hasActiveRole(user, 'customer');
  const first = user?.full_name?.trim().split(/\s+/)[0];
  const role = lock.role;
  const apply = () => router.push({ pathname: '/apply', params: { role } });

  const card = (() => {
    switch (lock.state) {
      case 'draft':
        return {
          title: 'Finish your registration',
          body: 'Your answers are saved as you go, so you can leave and come back. Once you send it in, we check your documents and call your guarantors.',
          action: { label: 'Continue registration', onPress: apply },
        };
      case 'changes_requested':
        return {
          title: 'A few things to fix',
          body: Object.keys(lock.application?.flags ?? {}).length
            ? `We looked at your registration and need you to change ${Object.keys(lock.application?.flags ?? {}).length === 1 ? 'one thing' : `${Object.keys(lock.application?.flags ?? {}).length} things`}. We'll take you straight to each one; then send it in again.`
            : 'We looked at your registration and need you to change something. Fix it and send it in again.',
          note: lock.application?.review_note ?? null,
          action: { label: 'Edit and send again', onPress: apply },
        };
      case 'pending':
        return {
          title: "We're reviewing your registration",
          body: `You sent it in on ${when(lock.application?.submitted_at ?? null)}. We check your documents and call your guarantors. When you're approved, this page unlocks by itself.`,
          action: {
            label: checking ? 'Checking…' : 'Check again',
            onPress: async () => {
              setChecking(true);
              await refreshUser();
              setChecking(false);
            },
          },
        };
      case 'suspended':
        return {
          title: `Your ${TITLE[role].toLowerCase()} account is paused`,
          body: 'Qyka has paused this role on your account for now. Message us on WhatsApp to find out why and to get it restored.',
          action: { label: 'Message us on WhatsApp', onPress: () => openWhatsApp(`Hi Qyka, my ${TITLE[role].toLowerCase()} account is paused. `) },
        };
    }
  })();

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-12 pt-4" showsVerticalScrollIndicator={false}>
        <View className="flex-row items-center justify-between">
          <Logo height={32} />
          <View className="rounded-full bg-brand-orange/15 px-3 py-1">
            <Text className="text-xs font-bold text-brand-orange-dark">{TITLE[role]}</Text>
          </View>
        </View>

        <Animated.View entering={FadeInDown.duration(400)} className="gap-1">
          <Text className="text-[30px] font-extrabold leading-[36px] tracking-tight text-ink">
            {first ? `Hi, ${first}` : 'Welcome'}
          </Text>
          <Text className="text-base leading-6 text-muted">
            {lock.state === 'suspended' ? 'Here is where things stand.' : 'Your dashboard is almost ready.'}
          </Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(400)} className="gap-3 rounded-3xl border-2 border-brand-orange/60 bg-surface p-5 ios:shadow-sm">
          <Text className="text-xl font-extrabold tracking-tight text-ink">{card.title}</Text>
          <Text className="text-sm leading-5 text-muted">{card.body}</Text>
          {'note' in card && card.note ? (
            <View className="rounded-2xl bg-brand-orange/10 p-3">
              <Text className="text-xs font-bold uppercase tracking-wide text-brand-orange-dark">What we need</Text>
              <Text className="mt-1 text-sm font-semibold leading-5 text-ink">{card.note}</Text>
            </View>
          ) : null}
          {lock.state === 'pending' && lock.application?.id ? <GuarantorProgress applicationId={lock.application.id} /> : null}
          {card.action ? <Button label={card.action.label} onPress={card.action.onPress} disabled={checking} /> : null}
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(140).duration(400)} className="gap-3">
          <Text className="ml-1 text-xs font-bold uppercase tracking-wide text-faint">{lock.state === 'suspended' ? 'Switched off for now' : 'Unlocks when you’re approved'}</Text>
          <View className="flex-row flex-wrap gap-3">
            {FEATURES[role].map((label) => (
              <Pressable
                key={label}
                onPress={() => setHint(lock.state === 'suspended' ? 'This is paused on your account for now.' : `“${label}” unlocks once you’re approved.`)}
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

        <Animated.View entering={FadeInDown.delay(200).duration(400)} className="gap-2">
          {canShop ? (
            <Button
              label="Shop as a customer"
              variant="outline"
              onPress={() => setConfirmingCustomer(true)}
            />
          ) : null}
          <Pressable
            onPress={() => setConfirmingSignOut(true)}
            accessibilityRole="button"
            className="min-h-[54px] items-center justify-center rounded-full border border-danger/30 bg-surface active:bg-red-50">
            <Text className="text-base font-semibold text-danger">Sign out</Text>
          </Pressable>
        </Animated.View>
      </ScrollView>

      <SwitchViewSheet
        to={confirmingCustomer ? 'customer' : null}
        onClose={() => setConfirmingCustomer(false)}
        onConfirm={() => {
          setConfirmingCustomer(false);
          setPreferCustomer(true);
          router.replace('/');
        }}
      />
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
