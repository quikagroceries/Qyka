import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import EditProfileSheet from '@/components/EditProfileSheet';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import Logo from '@/components/Logo';
import SignOutSheet from '@/components/SignOutSheet';
import { Text } from '@/components/Text';
import { Button, SafeAreaView } from '@/components/ui';
import { api, ApiError, type HubSetup as Setup } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';

const CHECK = 'M20 6 9 17l-5-5';

// "How a hub works", one card per job. Keep in step with the custody terms in HubRegistration.
const WALKTHROUGH = [
  {
    art: require('../../../assets/illustrations/order-handoff-vendor-customer.webp'),
    title: 'Receive',
    body: 'An agent brings a bag to your stall. Check every item against the list in the app and take a photo. If anything is missing or damaged, record it before you accept.',
  },
  {
    art: require('../../../assets/illustrations/net-bag.webp'),
    title: 'Keep',
    body: 'Mark the order ready, then keep it safe, dry and apart from your own goods. It is in your care until a rider collects it.',
  },
  {
    art: require('../../../assets/illustrations/rider-bicycle.webp'),
    title: 'Hand over',
    body: 'The rider tells you their code. Enter it in the app. It only lets the order go to the right rider. You never take money from anyone.',
  },
];

function Tick({ done, n }: { done: boolean; n: number }) {
  const colors = useColors();
  return done ? (
    <View className="h-8 w-8 items-center justify-center rounded-full bg-brand-army">
      <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.canvas} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        <Path d={CHECK} />
      </Svg>
    </View>
  ) : (
    <View className="h-8 w-8 items-center justify-center rounded-full border-2 border-brand-orange bg-surface">
      <Text className="text-sm font-extrabold text-brand-orange-dark">{n}</Text>
    </View>
  );
}

function Step({ n, done, title, body, action, onPress }: { n: number; done: boolean; title: string; body: string; action: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="flex-row items-center gap-3 rounded-3xl border border-line bg-surface p-4 ios:shadow-sm active:bg-sunken">
      <Tick done={done} n={n} />
      <View className="flex-1 gap-0.5">
        <Text className="text-base font-extrabold tracking-tight text-ink">{title}</Text>
        <Text className="text-sm leading-5 text-muted">{body}</Text>
      </View>
      <Text className={'text-sm font-bold ' + (done ? 'text-muted' : 'text-brand-orange-dark')}>{done ? 'Change' : action}</Text>
    </Pressable>
  );
}

/**
 * The newly approved shopkeeper's setup: check the hub's details, add a profile photo, add the bank account hub pay goes
 * to, and go through how a hub works. Finishing it puts the hub live (agents can drop orders there). The server checks
 * the photo and bank again, so this screen is the guide, not the guard.
 */
export default function HubSetup({ setup, onChanged }: { setup: Setup; onChanged: () => void }) {
  const router = useRouter();
  const { user, signOut } = useSession();
  const [detailsOk, setDetailsOk] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [editing, setEditing] = useState(false);
  const [walking, setWalking] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const first = user?.full_name?.trim().split(/\s+/)[0];
  const photo = setup.photo || !!user?.avatar_url;
  const ready = detailsOk && photo && setup.bank && understood;

  const finish = async () => {
    setBusy(true);
    setError('');
    try {
      await api.completeHubSetup();
      onChanged();
    } catch (e) {
      const fields = (e as ApiError).fields;
      setError(fields ? Object.values(fields).join('. ') : (e as Error).message);
      setBusy(false);
    }
  };

  const card = walking !== null ? WALKTHROUGH[walking] : null;

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-4 px-5 pb-12 pt-4" showsVerticalScrollIndicator={false}>
        <View className="flex-row items-center justify-between">
          <Logo height={32} />
          <View className="rounded-full bg-brand-orange px-3 py-1">
            <Text className="text-xs font-extrabold text-[#1A1A1A]">Hub</Text>
          </View>
        </View>

        <Animated.View entering={FadeInDown.duration(400)} className="gap-1 pb-1">
          <Text className="text-base font-semibold text-brand-orange-dark">You&apos;re approved{first ? `, ${first}` : ''}</Text>
          <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">Set up your hub</Text>
          <Text className="text-base leading-6 text-muted">Four quick steps. Your hub starts taking orders as soon as they&apos;re done.</Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(60).duration(400)} className="gap-3">
          <Step n={1} done={detailsOk} title={setup.hub_name} body={`Your hub in ${setup.market_name}. Agents will see this name.`} action="Looks right" onPress={() => setDetailsOk(!detailsOk)} />
          <Step n={2} done={photo} title="Add your photo" body="So agents and riders know who they are meeting." action="Add" onPress={() => setEditing(true)} />
          <Step n={3} done={setup.bank} title="Add your bank account" body="Where your hub pay is sent when you withdraw." action="Add" onPress={() => router.push('/payouts')} />
          <Step n={4} done={understood} title="How a hub works" body="Receive, keep, hand over: one minute to read." action="Read" onPress={() => setWalking(0)} />
        </Animated.View>

        {detailsOk ? null : (
          <Text className="px-2 text-xs leading-4 text-faint">Name or market wrong? Contact Qyka before you continue and we&apos;ll fix it.</Text>
        )}
        {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}
        <Button label="Open my hub" busy={busy} disabled={!ready} onPress={finish} />

        <Pressable onPress={() => setConfirmingSignOut(true)} hitSlop={8} className="items-center py-2">
          <Text className="text-sm font-bold text-muted">Sign out</Text>
        </Pressable>
      </ScrollView>

      <EditProfileSheet visible={editing} onClose={() => setEditing(false)} onSaved={onChanged} />
      <SignOutSheet visible={confirmingSignOut} onClose={() => setConfirmingSignOut(false)} onConfirm={signOut} />

      <Modal visible={card !== null} animationType="fade" onRequestClose={() => setWalking(null)}>
        <SafeAreaView className="flex-1 bg-canvas">
          {card && walking !== null ? (
            <Animated.View key={walking} entering={FadeIn.duration(300)} className="flex-1 justify-between px-6 pb-8 pt-4">
              <View className="flex-row items-center justify-between">
                <Pressable onPress={() => setWalking(null)} hitSlop={10} accessibilityLabel="Close" className="h-11 w-11 items-center justify-center rounded-full bg-surface active:bg-sunken">
                  <Text className="text-xl text-ink">✕</Text>
                </Pressable>
                <View className="flex-row gap-1.5">
                  {WALKTHROUGH.map((w, i) => (
                    <View key={w.title} className={'h-2 rounded-full ' + (i === walking ? 'w-6 bg-brand-orange' : 'w-2 bg-line')} />
                  ))}
                </View>
                <View className="h-11 w-11" />
              </View>
              <View className="items-center gap-4">
                <Image source={card.art} resizeMode="contain" style={{ width: 240, height: 180 }} />
                <Text className="text-sm font-bold uppercase tracking-wide text-brand-orange-dark">Step {walking + 1} of {WALKTHROUGH.length}</Text>
                <Text className="text-center text-[30px] font-extrabold tracking-tight text-ink">{card.title}</Text>
                <Text className="max-w-[320px] text-center text-base leading-6 text-muted">{card.body}</Text>
              </View>
              {walking < WALKTHROUGH.length - 1 ? (
                <Button label="Next" onPress={() => setWalking(walking + 1)} />
              ) : (
                <Button
                  label="I understand"
                  onPress={() => {
                    setUnderstood(true);
                    setWalking(null);
                  }}
                />
              )}
            </Animated.View>
          ) : null}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}
