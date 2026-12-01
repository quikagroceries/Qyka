import { useRouter } from 'expo-router';
import { cloneElement, useState, type ReactElement, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import EditProfileSheet from '@/components/EditProfileSheet';
import AppearanceSheet from '@/components/AppearanceSheet';
import LanguageSheet from '@/components/LanguageSheet';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import PageHeader from '@/components/PageHeader';
import SignOutSheet from '@/components/SignOutSheet';
import EmailReminder from '@/components/EmailReminder';
import { useTabBarClearance } from '@/components/FloatingTabBar';
import { Text } from '@/components/Text';
import { Avatar, SafeAreaView } from '@/components/ui';
import { LANGUAGES, useLanguage } from '@/lib/language';
import { THEME_MODES, useTheme } from '@/lib/theme';
import { useSession } from '@/lib/session';
import { useSuggestedEmail } from '@/lib/useSuggestedEmail';

const ICON = {
  phone: ['M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'],
  mail: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'm22 7-10 7L2 7'],
  sun: ['M12 3v2', 'M12 19v2', 'M5.6 5.6l1.4 1.4', 'M17 17l1.4 1.4', 'M3 12h2', 'M19 12h2', 'M5.6 18.4 7 17', 'M17 7l1.4-1.4', 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'],
  globe: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'],
  bell: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  camera: ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z', 'M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'],
};

const Glyph = ({ paths, color = '#D9702F', size = 20 }: { paths: string[]; color?: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    {paths.map((d) => (
      <Path key={d} d={d} />
    ))}
  </Svg>
);

/** One settings line: a peach icon tile, a label, and a value, a switch or a chevron on the right. */
function Row({ icon, label, value, onPress, right, first }: { icon: string[]; label: string; value?: string; onPress?: () => void; right?: ReactNode; first?: boolean }) {
  const body = (
    <View className={'flex-row items-center gap-3 px-4 py-3.5 ' + (first ? '' : 'border-t border-dashed border-line-strong')}>
      <View className="h-10 w-10 items-center justify-center rounded-2xl bg-brand-orange/15">
        <Glyph paths={icon} />
      </View>
      <Text className="text-base font-bold text-ink">{label}</Text>
      <View className="flex-1 items-end">
        {value ? (
          <Text className="text-sm text-muted" numberOfLines={1}>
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

// The shopkeeper's account page: who they are and their settings.
export default function AccountView({ fallbackName }: { fallbackName: string }) {
  const tabClearance = useTabBarClearance();
  const { user, signOut } = useSession();
  const suggestedEmail = useSuggestedEmail(user);
  const { language } = useLanguage();
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [pickingLanguage, setPickingLanguage] = useState(false);
  const [pickingAppearance, setPickingAppearance] = useState(false);
  const { mode: themeMode } = useTheme();
  const appearanceName = THEME_MODES.find((t) => t.mode === themeMode)?.title ?? 'System';

  const name = user?.full_name || fallbackName;
  const contact = user?.phone || user?.email || '';
  const languageName = LANGUAGES.find((l) => l.code === language)?.native ?? 'English';

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={[]}>
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pt-3" contentContainerStyle={{ paddingBottom: tabClearance }} showsVerticalScrollIndicator={false}>
        <PageHeader top="Your" accent="account" subtitle="Your details and settings" />

        <EmailReminder />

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
              <Text className="text-xs font-bold text-brand-orange-dark">Shopkeeper</Text>
            </View>
          </View>
          <Pressable
            onPress={() => setEditing(true)}
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            hitSlop={6}
            className="self-start rounded-full border border-line-strong bg-surface px-3.5 py-1.5 active:bg-sunken">
            <Text className="text-xs font-bold text-ink">Edit</Text>
          </Pressable>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(120).duration(450)} className="overflow-hidden rounded-3xl border border-line bg-surface ios:shadow-sm">
          {[
            user?.phone ? <Row key="phone" icon={ICON.phone} label="Phone" value={user.phone} /> : null,
            <Row key="email" icon={ICON.mail} label="Email" value={user?.email ?? (suggestedEmail ? `${suggestedEmail} · not verified` : 'Add your email')} onPress={() => setEditing(true)} />,
            <Row key="language" icon={ICON.globe} label="Language" value={languageName} onPress={() => setPickingLanguage(true)} />,
            <Row key="appearance" icon={ICON.sun} label="Appearance" value={appearanceName} onPress={() => setPickingAppearance(true)} />,
            <Row key="notifications" icon={ICON.bell} label="Notifications" onPress={() => router.push('/notifications')} />,
          ]
            .filter((row): row is ReactElement<{ first?: boolean }> => !!row)
            .map((row, i) => (i === 0 ? cloneElement(row, { first: true }) : row))}
        </Animated.View>

        <Pressable
          onPress={() => setConfirmingSignOut(true)}
          accessibilityRole="button"
          className="min-h-[54px] items-center justify-center rounded-full border border-danger/30 bg-surface active:bg-red-50"
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
          <Text className="text-base font-semibold text-danger">Sign out</Text>
        </Pressable>

        <Text className="text-center text-xs text-faint">Qyka Hub · version 1.0.0</Text>
      </ScrollView>

      <EditProfileSheet visible={editing} onClose={() => setEditing(false)} />
      <SignOutSheet
        visible={confirmingSignOut}
        onClose={() => setConfirmingSignOut(false)}
        onConfirm={() => {
          setConfirmingSignOut(false);
          signOut();
        }}
      />
      <LanguageSheet visible={pickingLanguage} onClose={() => setPickingLanguage(false)} />
      <AppearanceSheet visible={pickingAppearance} onClose={() => setPickingAppearance(false)} />
    </SafeAreaView>
  );
}
