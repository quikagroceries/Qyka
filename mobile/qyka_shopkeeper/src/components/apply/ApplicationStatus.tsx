import { useFocusEffect, useRouter } from 'expo-router';
import { fixLabel } from '@/components/apply/SentBack';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeInDown } from 'react-native-reanimated';

import OrderBackdrop from '@/components/customer/OrderBackdrop';
import Logo from '@/components/Logo';
import SignOutSheet from '@/components/SignOutSheet';
import { Text } from '@/components/Text';
import { Button, Float, SafeAreaView } from '@/components/ui';
import { api } from '@/lib/api';
import { hubApplication } from '@/lib/home';
import type { ApplicationSummary } from '@/lib/types';
import { useSession } from '@/lib/session';

const STALL = require('../../../assets/illustrations/market-stall-produce.webp');

type Call = { slot: number; status: 'to_call' | 'confirmed' | 'declined' | 'unreachable'; attempts: number };
const CALL_LABEL: Record<Call['status'], string> = { to_call: 'Not called yet', confirmed: 'Confirmed', declined: 'Could not confirm', unreachable: "Couldn't reach them yet" };

/**
 * Home for someone who doesn't run a hub yet: what applying involves, or where their registration stands (being
 * filled in, sent back with a note, with our team, or turned down). Once approved, the app moves on to the hub setup
 * by itself (the session refreshes whenever the app comes back to the front, or on pull-to-refresh here).
 */
/** The parts our team sent back to fix, as [field key, reason] pairs. */
function fixesOf(app: ApplicationSummary | null): [string, string][] {
  return app?.status === 'changes_requested' && app.flags ? Object.entries(app.flags) : [];
}

/** Each part our team sent back, with their reason. Tapping one opens the registration right on it. */
function FixesCard({ fixes }: { fixes: [string, string][] }) {
  const router = useRouter();
  return (
    <Animated.View entering={FadeInDown.delay(90).duration(400)} className="gap-2 rounded-3xl border-2 border-brand-orange/60 bg-surface p-4">
      <Text className="text-xs font-bold uppercase tracking-wide text-faint">To fix</Text>
      {fixes.map(([key, why]) => (
        <Pressable
          key={key}
          onPress={() => router.push({ pathname: '/apply', params: { fix: key } })}
          accessibilityRole="button"
          accessibilityLabel={`Fix ${fixLabel(key)}: ${why}`}
          className="flex-row items-center gap-3 rounded-2xl bg-sunken px-3 py-2.5 active:opacity-70"
        >
          <View className="flex-1">
            <Text className="text-sm font-bold text-ink">{fixLabel(key)}</Text>
            <Text className="text-sm text-muted">{why}</Text>
          </View>
          <Text className="text-sm font-bold text-brand-orange-dark">Fix ›</Text>
        </Pressable>
      ))}
    </Animated.View>
  );
}

export default function ApplicationStatus() {
  const router = useRouter();
  const { user, refreshUser, signOut } = useSession();
  const [refreshing, setRefreshing] = useState(false);
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const app = hubApplication(user);
  const first = user?.full_name?.trim().split(/\s+/)[0];
  const fixes = fixesOf(app);

  // While it's with our team, show how the guarantor calls are going.
  const appId = app?.status === 'pending' ? app.id : null;
  useFocusEffect(
    useCallback(() => {
      if (!appId) return;
      let alive = true;
      api.guarantorStatus(appId).then((g) => alive && setCalls(g.guarantors)).catch(() => undefined);
      return () => {
        alive = false;
      };
    }, [appId]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await refreshUser();
    setRefreshing(false);
  };

  const open = () => router.push('/apply');

  let title: string;
  let body: string;
  let action: { label: string; onPress: () => void } | null = null;
  switch (app?.status) {
    case 'draft':
      title = 'Finish your registration';
      body = "Everything you've filled in is saved. Pick up where you left off.";
      action = { label: 'Continue registration', onPress: open };
      break;
    case 'changes_requested':
      title = 'A few changes needed';
      body = fixes.length
        ? `Our team looked at your registration and needs ${fixes.length === 1 ? 'one thing' : `${fixes.length} things`} fixed before they can approve it. Tap one to go straight to it.`
        : 'Our team looked at your registration and needs something fixed before they can approve it.';
      action = { label: 'Fix and send again', onPress: () => (fixes.length ? router.push({ pathname: '/apply', params: { fix: fixes[0][0] } }) : open()) };
      break;
    case 'pending':
      title = 'Your registration is with our team';
      body = "We're checking your documents and calling your guarantors. We may also visit your stall. You'll get a WhatsApp message from us once you're approved.";
      break;
    case 'rejected':
      title = "We couldn't approve your hub";
      body = 'Thank you for applying. This time we were not able to approve your registration.';
      break;
    default:
      title = 'Run a Qyka hub from your stall';
      body = 'Agents drop customers’ orders at your stall, you keep them safe, and riders collect them. You earn a fee for every order that passes through.';
      action = { label: 'Start registration', onPress: open };
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <OrderBackdrop />
      <ScrollView
        contentContainerClassName="gap-5 px-5 pb-12 pt-4"
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#D9702F" />}>
        <View className="flex-row items-center justify-between">
          <Logo height={32} />
          <View className="rounded-full bg-brand-orange px-3 py-1">
            <Text className="text-xs font-extrabold text-[#1A1A1A]">Hub</Text>
          </View>
        </View>

        <Animated.View entering={FadeInDown.duration(400)} className="items-center">
          <Float>
            <Image source={STALL} resizeMode="contain" style={{ width: 210, height: 150 }} />
          </Float>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).duration(400)} className="gap-1">
          {first ? <Text className="text-base font-semibold text-brand-orange-dark">Hi, {first}</Text> : null}
          <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">{title}</Text>
          <Text className="text-base leading-6 text-muted">{body}</Text>
        </Animated.View>

        {fixes.length ? <FixesCard fixes={fixes} /> : null}

        {app?.review_note && (app.status === 'changes_requested' || app.status === 'rejected') ? (
          <Animated.View entering={FadeInDown.delay(100).duration(400)} className="gap-1 rounded-3xl border-2 border-brand-orange/60 bg-surface p-5">
            <Text className="text-xs font-bold uppercase tracking-wide text-faint">From our team</Text>
            <Text className="text-base leading-6 text-ink">{app.review_note}</Text>
          </Animated.View>
        ) : null}

        {!app ? (
          <Animated.View entering={FadeInDown.delay(100).duration(400)} className="gap-3 rounded-3xl border border-line bg-surface p-5 ios:shadow-sm">
            <Text className="text-lg font-extrabold tracking-tight text-ink">What you&apos;ll need</Text>
            {[
              'Your NIN and a valid ID',
              'Proof of your home address',
              'To be at your stall, to photograph it',
              'Two people who can vouch for you',
            ].map((t) => (
              <View key={t} className="flex-row items-start gap-2.5">
                <View className="mt-[7px] h-1.5 w-1.5 rounded-full bg-brand-orange" />
                <Text className="flex-1 text-sm leading-5 text-muted">{t}</Text>
              </View>
            ))}
            <Text className="text-xs leading-4 text-faint">It takes about 15 minutes, and saves as you go.</Text>
          </Animated.View>
        ) : null}

        {app?.status === 'pending' && calls ? (
          <Animated.View entering={FadeInDown.delay(100).duration(400)} className="gap-3 rounded-3xl border border-line bg-surface p-5 ios:shadow-sm">
            <Text className="text-lg font-extrabold tracking-tight text-ink">Guarantor calls</Text>
            {calls.map((c) => (
              <View key={c.slot} className="flex-row items-center justify-between">
                <Text className="text-sm font-semibold text-ink">Guarantor {c.slot}</Text>
                <Text className={'text-sm font-bold ' + (c.status === 'confirmed' ? 'text-brand-army' : 'text-muted')}>{CALL_LABEL[c.status]}</Text>
              </View>
            ))}
          </Animated.View>
        ) : null}

        {action ? <Button label={action.label} onPress={action.onPress} /> : null}
        {app?.status === 'pending' ? <Button label={refreshing ? 'Checking…' : 'Check again'} variant="neutral" onPress={refresh} /> : null}

        <Pressable onPress={() => setConfirmingSignOut(true)} hitSlop={8} className="items-center py-2">
          <Text className="text-sm font-bold text-muted">Sign out</Text>
        </Pressable>
      </ScrollView>
      <SignOutSheet visible={confirmingSignOut} onClose={() => setConfirmingSignOut(false)} onConfirm={signOut} />
    </SafeAreaView>
  );
}
