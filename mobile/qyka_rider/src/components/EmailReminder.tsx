import { useEffect, useState } from 'react';
import * as SecureStore from 'expo-secure-store';
import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import EditProfileSheet from '@/components/EditProfileSheet';
import { Text } from '@/components/Text';
import { useSession } from '@/lib/session';
import { useSuggestedEmail } from '@/lib/useSuggestedEmail';

const SNOOZE_DAYS = 7;
const MAIL = ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z', 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7'];
const keyFor = (userId: string) => `qyka_email_reminder_${userId}`;

/**
 * A gentle nudge to verify an email, shown until the account has one. "Later" hides it for a week; it never blocks
 * anything. Tapping Verify opens the profile sheet, where the email is confirmed with a code (the address from their
 * registration, if they gave one, is already filled in).
 */
export default function EmailReminder() {
  const { user, guest } = useSession();
  const suggested = useSuggestedEmail(user);
  // null until the saved "Later" has been read; then whether it is still in force.
  const [snoozed, setSnoozed] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const id = user?.id;

  useEffect(() => {
    if (!id || guest) return;
    let alive = true;
    SecureStore.getItemAsync(keyFor(id))
      .then((v) => alive && setSnoozed(!!v && Number(v) > Date.now()))
      .catch(() => alive && setSnoozed(false));
    return () => {
      alive = false;
    };
  }, [id, guest]);

  if (!user || guest || user.email || snoozed !== false) return null;

  const later = () => {
    const until = Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000;
    setSnoozed(true);
    void SecureStore.setItemAsync(keyFor(user.id), String(until)).catch(() => undefined);
  };

  return (
    <>
      <View className="gap-3 rounded-3xl border border-line bg-surface p-4">
        <View className="flex-row items-start gap-3">
          <View className="h-10 w-10 items-center justify-center rounded-2xl bg-brand-orange/15">
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#D9702F" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              {MAIL.map((d) => (
                <Path key={d} d={d} />
              ))}
            </Svg>
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-extrabold tracking-tight text-ink">Verify your email</Text>
            <Text className="text-sm leading-5 text-muted">
              {suggested ? `We have ${suggested} from your registration. Confirm it with a code` : 'Add an email and confirm it with a code'} so you can recover your account and get receipts.
            </Text>
          </View>
        </View>
        <View className="flex-row items-center justify-end gap-5">
          <Pressable onPress={later} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remind me later">
            <Text className="text-sm font-bold text-muted">Later</Text>
          </Pressable>
          <Pressable
            onPress={() => setOpen(true)}
            accessibilityRole="button"
            className="rounded-full bg-brand-orange px-5 py-2.5 active:bg-brand-orange-dark">
            <Text className="text-sm font-bold text-[#1A1A1A]">Verify now</Text>
          </Pressable>
        </View>
      </View>
      <EditProfileSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}
