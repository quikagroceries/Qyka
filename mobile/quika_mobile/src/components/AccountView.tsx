import { useRouter } from 'expo-router';
import { cloneElement, useState, type ReactElement, type ReactNode } from 'react';
import { Pressable, ScrollView, View, type ImageSourcePropType } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import EditProfileSheet from '@/components/EditProfileSheet';
import AppearanceSheet from '@/components/AppearanceSheet';
import LanguageSheet from '@/components/LanguageSheet';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import PageHeader from '@/components/PageHeader';
import SegmentedToggle from '@/components/SegmentedToggle';
import SignOutSheet from '@/components/SignOutSheet';
import MarketSheet from '@/components/agent/MarketSheet';
import SwitchViewSheet from '@/components/SwitchViewSheet';
import EmailReminder from '@/components/EmailReminder';
import StatTiles from '@/components/StatTiles';
import { Text, useBigText } from '@/components/Text';
import { Avatar, Button, cardClass, MONEY_INK, MONEY_MUTED, MoneyCard, SafeAreaView, TINT } from '@/components/ui';
import { naira } from '@/lib/format';
import { LANGUAGES, useLanguage } from '@/lib/language';
import { THEME_MODES, useTheme } from '@/lib/theme';
import { useAssignedMarket } from '@/lib/agentData';
import { useOrders } from '@/lib/orderStore';
import { useWallet, useWalletSync } from '@/lib/wallet';
import { isHistory } from '@/lib/orderStatus';
import { hasActiveRole, openApplication, rejectedApplication } from '@/lib/home';
import { useSession } from '@/lib/session';
import { useSuggestedEmail } from '@/lib/useSuggestedEmail';
import { useSignInPrompt } from '@/lib/signInPrompt';
import { WHATSAPP_DISPLAY } from '@/lib/site';
import { openWhatsApp } from '@/lib/whatsapp';

const ICON = {
  phone: ['M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'],
  mail: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'm22 7-10 7L2 7'],
  pin: ['M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z', 'M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
  sun: ['M12 3v2', 'M12 19v2', 'M5.6 5.6l1.4 1.4', 'M17 17l1.4 1.4', 'M3 12h2', 'M19 12h2', 'M5.6 18.4 7 17', 'M17 7l1.4-1.4', 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  globe: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'],
  bell: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  whatsapp: ['M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21', 'M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1'],
  camera: ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z', 'M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
};

const BAG = ['M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z', 'M3 6h18', 'M16 10a4 4 0 0 1-8 0'];
const CLIPBOARD = ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'];

const ROLE_LABEL: Record<string, string> = { customer: 'Customer', agent: 'Agent', rider: 'Rider', shopkeeper: 'Shopkeeper' };

const Glyph = ({ paths, color = '#D9702F', size = 20 }: { paths: string[]; color?: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    {paths.map((d) => (
      <Path key={d} d={d} />
    ))}
  </Svg>
);

/** One settings line: a peach icon tile, a label, and a value, a switch or a chevron on the right. */
function Row({ icon, label, value, onPress, right, first }: { icon: string[]; label: string; value?: string; onPress?: () => void; right?: ReactNode; first?: boolean }) {
  // With big text there's no room for the label and its value side by side, so the value goes underneath.
  const big = useBigText();
  const body = (
    <View className={'flex-row items-center gap-3 px-4 py-3.5 ' + (first ? '' : 'border-t border-dashed border-line-strong')}>
      <View className="h-10 w-10 items-center justify-center rounded-2xl bg-brand-orange/15">
        <Glyph paths={icon} />
      </View>
      <View className={big ? 'flex-1 gap-0.5' : 'flex-1 flex-row items-center gap-3'}>
        <Text className="text-base font-bold text-ink">{label}</Text>
        {value ? (
          <Text className={big ? 'text-sm text-muted' : 'flex-1 text-right text-sm text-muted'} numberOfLines={big ? 2 : 1}>
            {value}
          </Text>
        ) : null}
      </View>
      {right ?? (onPress ? <Text className="text-2xl text-brand-orange-dark">›</Text> : null)}
    </View>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" className="active:bg-surface-2">
      {body}
    </Pressable>
  ) : (
    body
  );
}

function ApplyCard({ title, blurb, image, tint, onPress }: { title: string; blurb: string; image: ImageSourcePropType; tint: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className="flex-row items-center gap-4 overflow-hidden rounded-3xl border border-line bg-surface p-4 ios:shadow-sm active:bg-surface-2"
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      <View className={`h-[72px] w-[72px] items-center justify-center rounded-2xl ${tint}`}>
        <Image source={image} resizeMode="contain" className="h-[58px] w-[58px]" />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-lg font-extrabold tracking-tight text-ink">{title}</Text>
        <Text className="text-sm leading-5 text-muted">{blurb}</Text>
      </View>
      <Text className="text-2xl text-brand-orange-dark">›</Text>
    </Pressable>
  );
}

// Riders have their own app, Qyka Rider: this app only points them to it.
function RiderAppCard() {
  return (
    <View className={cardClass() + ' flex-row items-center gap-4 p-4'}>
      <View className={`h-[72px] w-[72px] items-center justify-center rounded-2xl ${TINT.active}`}>
        <Image source={require('../../assets/illustrations/dispatch-rider.webp')} resizeMode="contain" className="h-[58px] w-[58px]" />
      </View>
      <View className="flex-1 gap-0.5">
        <Text className="text-lg font-extrabold tracking-tight text-ink">Deliver with Qyka Rider</Text>
        <Text className="text-sm leading-5 text-muted">Riders use their own app. Get Qyka Rider from the App Store or Google Play and apply there.</Text>
      </View>
    </View>
  );
}

// One way to earn (agent or rider), shown by where the person's application for it stands (as the server sees it): not started,
// being filled in, waiting for review, sent back to fix, or turned down.
function EarnCard({ kind, title, blurb, image, tint }: { kind: 'agent' | 'rider'; title: string; blurb: string; image: ImageSourcePropType; tint: string }) {
  const router = useRouter();
  const { user, setPreferCustomer } = useSession();
  const open = openApplication(user, kind);
  const turnedDown = rejectedApplication(user, kind);
  const apply = () => router.push({ pathname: '/apply', params: { role: kind } });
  // Their application lives on its own dashboard (locked until they're approved).
  const openDashboard = () => {
    setPreferCustomer(false);
    router.replace('/');
  };

  if (open) {
    const copy = {
      draft: { badge: 'In progress', text: 'Your answers are saved. Finish your registration and send it in.', cta: 'Continue registration', go: apply },
      pending: { badge: 'Under review', text: "We're checking your documents and calling your guarantors. You'll be able to start once you're approved.", cta: 'See where it stands', go: openDashboard },
      changes_requested: { badge: 'Needs changes', text: Object.keys(open.flags ?? {}).length ? `${Object.keys(open.flags ?? {}).length} thing${Object.keys(open.flags ?? {}).length === 1 ? '' : 's'} to fix. We'll take you straight to each one.` : open.review_note ? `We need you to fix something: ${open.review_note}` : 'We need you to change something before we can approve you.', cta: 'Edit and send again', go: apply },
    }[open.status as 'draft' | 'pending' | 'changes_requested'];
    return (
      <View className="gap-2 rounded-3xl border-2 border-brand-orange/60 bg-surface p-4 ios:shadow-sm">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-lg font-extrabold tracking-tight text-ink">{kind === 'agent' ? 'Agent' : 'Rider'} application</Text>
          <View className="rounded-full bg-brand-orange/15 px-2.5 py-0.5">
            <Text className="text-xs font-bold text-brand-orange-dark">{copy.badge}</Text>
          </View>
        </View>
        <Text className="text-sm leading-5 text-muted">{copy.text}</Text>
        <Button label={copy.cta} variant="outline" onPress={copy.go} />
      </View>
    );
  }
  return (
    <View className="gap-2">
      {turnedDown ? (
        <View className="rounded-2xl bg-brand-orange/10 px-4 py-3">
          <Text className="text-sm font-semibold leading-5 text-ink">
            Your last {kind} application wasn&apos;t approved{turnedDown.review_note ? `: ${turnedDown.review_note}` : '.'} You can apply again after a short wait.
          </Text>
        </View>
      ) : null}
      <ApplyCard title={turnedDown ? `Apply again as ${kind === 'agent' ? 'an agent' : 'a rider'}` : title} blurb={blurb} image={image} tint={tint} onPress={apply} />
    </View>
  );
}

// The account page for every role: who you are, your settings, and (for customers) your wallet
// and the ways to start earning with Qyka.
export default function AccountView({ fallbackName }: { fallbackName: string }) {
  const { user, guest, signOut, switchRole } = useSession();
  const suggestedEmail = useSuggestedEmail(user);
  const { language } = useLanguage();
  const router = useRouter();
  const askToSignIn = useSignInPrompt();
  const [switchError, setSwitchError] = useState('');
  const [editing, setEditing] = useState(false);
  const [marketOpen, setMarketOpen] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  // The view they asked to move to, held until they say yes (a stray tap must not switch them).
  const [switchTo, setSwitchTo] = useState<'customer' | 'agent' | null>(null);
  const [switching, setSwitching] = useState(false);
  const [pickingLanguage, setPickingLanguage] = useState(false);
  const [pickingAppearance, setPickingAppearance] = useState(false);
  const { mode: themeMode } = useTheme();
  const appearanceName = THEME_MODES.find((t) => t.mode === themeMode)?.title ?? 'System';

  const name = guest ? 'Guest' : user?.full_name || fallbackName;
  const contact = guest ? 'Browsing as a guest' : user?.phone || user?.email || '';
  const customer = user?.role === 'customer' && !guest;
  const agent = user?.role === 'agent';
  const assignedMarket = useAssignedMarket(agent);
  // An approved agent who is also a customer can switch between the two.
  const canSwitch = hasActiveRole(user, 'agent') && hasActiveRole(user, 'customer') && (user?.role === 'customer' || user?.role === 'agent');
  // Someone who already holds (or has paused) a job can't take a second one, so the "earn" cards are for everyone else.
  const hasJob = !!user?.roles?.some((g) => (g.role === 'agent' || g.role === 'rider' || g.role === 'shopkeeper'));
  const orders = useOrders();
  useWalletSync(30000);
  const { balance } = useWallet();
  const delivered = orders.filter((o) => o.status === 'delivered' || o.status === 'closed').length;
  const activeCount = orders.filter((o) => !isHistory(o.status)).length;
  const languageName = LANGUAGES.find((l) => l.code === language)?.native ?? 'English';

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={[]}>
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-32 pt-3" showsVerticalScrollIndicator={false}>
        <PageHeader top="Your" accent="account" subtitle="Your details and settings" />

        <EmailReminder />

        {guest ? null : (
          <Animated.View entering={FadeInDown.delay(60).duration(450)} className="flex-row items-center gap-4 rounded-3xl border border-line bg-surface p-4 ios:shadow-sm">
            <Pressable onPress={() => setEditing(true)} accessibilityRole="button" accessibilityLabel="Change profile photo" className="rounded-full bg-brand-orange/15 p-1.5">
              <Avatar uri={user?.avatar_url} name={name} className="h-[68px] w-[68px]" />
              <View className="absolute -bottom-0.5 -right-0.5 h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-brand-orange">
                <Glyph paths={ICON.camera} color="#1A1A1A" size={14} />
              </View>
            </Pressable>
            <View className="flex-1 gap-1">
              <Text className="text-xl font-extrabold tracking-tight text-ink" numberOfLines={1}>
                {name}
              </Text>
              {contact ? (
                <Text className="text-sm text-muted" numberOfLines={1}>
                  {contact}
                </Text>
              ) : null}
              <View className="self-start rounded-full bg-brand-orange/15 px-2.5 py-0.5">
                <Text className="text-xs font-bold text-brand-orange-dark">{guest ? 'Guest' : ROLE_LABEL[user?.role ?? ''] ?? fallbackName}</Text>
              </View>
            </View>
            {guest ? null : (
              <Pressable
                onPress={() => setEditing(true)}
                accessibilityRole="button"
                accessibilityLabel="Edit profile"
                hitSlop={6}
                className="self-start rounded-full border border-line-strong bg-surface px-3.5 py-1.5 active:bg-sunken">
                <Text className="text-xs font-bold text-ink">Edit</Text>
              </Pressable>
            )}
          </Animated.View>
        )}

        {guest ? (
          <Animated.View entering={FadeInDown.delay(120).duration(450)} className="gap-2 rounded-3xl border-2 border-brand-orange bg-surface p-5 ios:shadow-sm">
            <View className="items-center">
              <Image source={require('../../assets/illustrations/step-write-list.webp')} resizeMode="contain" style={{ width: 150, height: 110 }} />
            </View>
            <Text className="text-lg font-extrabold tracking-tight text-ink">Save your orders</Text>
            <Text className="text-sm leading-5 text-muted">Sign in or create an account to track orders, keep your address and chat with your agent.</Text>
            <Button label="Sign in or create account" className="mt-1" onPress={() => askToSignIn('Sign in to keep your orders and chat with your agent.')} />
          </Animated.View>
        ) : null}

        {canSwitch ? (
          <Animated.View entering={FadeInDown.delay(100).duration(450)} className="gap-3 rounded-3xl border border-line bg-surface p-4 ios:shadow-sm">
            <View className="gap-0.5">
              <Text className="text-base font-extrabold tracking-tight text-ink">{agent ? 'You’re working as an agent' : 'You’re shopping as a customer'}</Text>
              <Text className="text-sm leading-5 text-muted">{agent ? 'Switch to place your own orders.' : 'Switch to pick up orders as a Qyka agent.'}</Text>
            </View>
            <SegmentedToggle
              value={agent ? 'agent' : 'customer'}
              onChange={(role) => {
                if ((role === 'agent') === agent) return; // already there
                setSwitchError('');
                setSwitchTo(role as 'customer' | 'agent');
              }}
              segments={[
                { id: 'customer', label: 'Customer', icon: BAG },
                { id: 'agent', label: 'Agent', icon: CLIPBOARD },
              ]}
            />
            {switchError ? <Text className="text-sm font-semibold text-red-700">{switchError}</Text> : null}
          </Animated.View>
        ) : null}

        {customer ? (
          <MoneyCard delay={120} onPress={() => router.push('/customer/wallet')} label="Open your wallet" className="flex-row items-center justify-between">
            <View className="gap-0.5">
              <Text className={`text-sm font-semibold ${MONEY_MUTED}`}>Wallet balance</Text>
              <Text className={`text-[32px] font-extrabold leading-[38px] tracking-tight ${MONEY_INK}`}>{balance === null ? '…' : naira(balance)}</Text>
            </View>
            <View className="items-end gap-1">
              <Text className={`max-w-[120px] text-right text-xs leading-4 ${MONEY_MUTED}`}>Add money, see your history.</Text>
              <Text className="text-xl text-brand-orange">›</Text>
            </View>
          </MoneyCard>
        ) : null}

        {customer ? (
          <StatTiles
            delay={150}
            items={[
              { value: orders.length, label: 'Orders', art: require('../../assets/illustrations/step-write-list.webp'), tint: 'bg-brand-orange/15' },
              { value: activeCount, label: 'Active', art: require('../../assets/illustrations/app-tracking-screen.webp'), tint: 'bg-brand-orange/15', hot: activeCount > 0 },
              { value: delivered, label: 'Delivered', art: require('../../assets/illustrations/final-door-handoff.webp'), tint: 'bg-brand-green/15' },
            ]}
          />
        ) : null}

        <Animated.View entering={FadeInDown.delay(180).duration(450)} className="overflow-hidden rounded-3xl border border-line bg-surface ios:shadow-sm">
          {[
            user?.phone ? <Row key="phone" icon={ICON.phone} label="Phone" value={user.phone} /> : null,
            guest ? null : <Row key="email" icon={ICON.mail} label="Email" value={user?.email ?? (suggestedEmail ? `${suggestedEmail} · not verified` : 'Add your email')} onPress={() => setEditing(true)} />,
            customer ? <Row key="address" icon={ICON.pin} label="Delivery address" value={user?.default_delivery_address ?? 'Not set'} onPress={() => setEditing(true)} /> : null,
            agent && assignedMarket ? <Row key="market" icon={ICON.pin} label="Assigned market" value={assignedMarket} onPress={() => setMarketOpen(true)} /> : null,
            <Row key="language" icon={ICON.globe} label="Language" value={languageName} onPress={() => setPickingLanguage(true)} />,
            <Row key="appearance" icon={ICON.sun} label="Appearance" value={appearanceName} onPress={() => setPickingAppearance(true)} />,
            <Row
              key="notifications"
              icon={ICON.bell}
              label="Notifications"
              onPress={() => router.push('/notifications')}
            />,
            // A real person to talk to, on the app most people already use.
            <Row key="help" icon={ICON.whatsapp} label="Help on WhatsApp" value={WHATSAPP_DISPLAY} onPress={() => openWhatsApp('Hi Qyka, I need help with ')} />,
          ]
            .filter((row): row is ReactElement<{ first?: boolean }> => !!row)
            .map((row, i) => (i === 0 ? cloneElement(row, { first: true }) : row))}
        </Animated.View>

        {customer && !hasJob ? (
          <Animated.View entering={FadeInDown.delay(240).duration(450)} className="gap-3">
            <View className="gap-0.5">
              <Text className="text-lg font-extrabold tracking-tight text-ink">Earn with Qyka</Text>
              <Text className="text-sm text-muted">Your details are filled in for you.</Text>
            </View>
            <EarnCard
              kind="agent"
              title="Become an agent"
              blurb="Shop the market for customers and earn on every order."
              image={require('../../assets/illustrations/shopper-agent.webp')}
              tint="bg-brand-green/15"
            />
            <RiderAppCard />
          </Animated.View>
        ) : null}

        {guest ? null : (
          <Pressable
            onPress={() => setConfirmingSignOut(true)}
            accessibilityRole="button"
            className="min-h-[54px] items-center justify-center rounded-full border border-danger/30 bg-surface active:bg-red-50"
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <Text className="text-base font-semibold text-danger">Sign out</Text>
          </Pressable>
        )}


        <Text className="text-center text-xs text-faint">Qyka · version 1.0.0</Text>
      </ScrollView>

      <EditProfileSheet visible={editing} onClose={() => setEditing(false)} />
      <MarketSheet visible={marketOpen} onClose={() => setMarketOpen(false)} current={assignedMarket} />
      <SignOutSheet
        visible={confirmingSignOut}
        onClose={() => setConfirmingSignOut(false)}
        onConfirm={() => {
          setConfirmingSignOut(false);
          signOut();
        }}
      />
      <SwitchViewSheet
        to={switchTo}
        busy={switching}
        error={switchError}
        onClose={() => {
          if (switching) return;
          setSwitchTo(null);
          setSwitchError('');
        }}
        onConfirm={async () => {
          if (!switchTo) return;
          setSwitchError('');
          setSwitching(true);
          try {
            await switchRole(switchTo);
            setSwitchTo(null);
          } catch (e) {
            setSwitchError((e as Error).message); // e.g. refused while an order is in progress: shown in the sheet
          } finally {
            setSwitching(false);
          }
        }}
      />
      <LanguageSheet visible={pickingLanguage} onClose={() => setPickingLanguage(false)} />
      <AppearanceSheet visible={pickingAppearance} onClose={() => setPickingAppearance(false)} />
    </SafeAreaView>
  );
}
