import AddressPicker, { type AddressValue } from '@/components/AddressPicker';
import { useState } from 'react';
import Svg, { Path } from 'react-native-svg';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import { Text } from '@/components/Text';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';
import { Avatar, Button, Field } from '@/components/ui';
import MarketChangeSection from '@/components/agent/MarketChangeSection';
import { fixLabel } from '@/components/agent/SentBack';
import { openApplication } from '@/lib/home';
import { useRouter } from 'expo-router';
import { api, uploadImage } from '@/lib/api';
import { DEV_TOOLS } from '@/lib/devFlags';
import { pickPhoto } from '@/lib/pickPhoto';
import { useSheetSpace } from '@/lib/useSheetSpace';
import { useSuggestedEmail } from '@/lib/useSuggestedEmail';
import { useAssignedMarket } from '@/lib/agentData';
import { isEmail } from '@/lib/validate';
import { useSession } from '@/lib/session';
import { useColors } from '@/lib/theme';

const CAMERA = ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z', 'M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'];
const IMAGE = ['M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z', 'M9 9.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z', 'm21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21'];
const TRASH = ['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M10 11v6', 'M14 11v6'];
const LOCK = ['M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2Z', 'M7 11V7a5 5 0 0 1 10 0v4'];

/** One photo action: an icon over its label, in an equal-width tile. */
function PhotoAction({ icon, label, onPress, disabled, danger }: { icon: string[]; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const colors = useColors();
  const color = danger ? colors.danger : colors['brand-orange-dark'];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={'flex-1 items-center gap-1.5 rounded-2xl border bg-surface py-3 active:bg-sunken ' + (danger ? 'border-red-200' : 'border-line') + (disabled ? ' opacity-60' : '')}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}>
      <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        {icon.map((d) => (
          <Path key={d} d={d} />
        ))}
      </Svg>
      <Text className={'text-xs font-bold ' + (danger ? 'text-red-700' : 'text-ink')}>{label}</Text>
    </Pressable>
  );
}

/** A detail you can see but not change here: a normal white field, with a lock (or a Verified badge) so it reads as locked on purpose. */
function LockedField({ value, verified }: { value: string; verified?: boolean }) {
  const colors = useColors();
  return (
    <View className="min-h-[54px] flex-row items-center justify-between gap-3 rounded-full border border-line bg-surface pl-5 pr-4">
      <Text className="flex-1 text-base text-ink" numberOfLines={1}>
        {value}
      </Text>
      {verified ? (
        <View className="flex-row items-center gap-1 rounded-full bg-brand-green/20 px-2.5 py-1">
          <Text className="text-[11px] font-extrabold text-brand-army">✓</Text>
          <Text className="text-[11px] font-bold text-brand-army">Verified</Text>
        </View>
      ) : (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.faint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          {LOCK.map((d) => (
            <Path key={d} d={d} />
          ))}
        </Svg>
      )}
    </View>
  );
}

const Label = ({ children }: { children: string }) => <Text className="mb-1.5 ml-2 text-xs font-bold uppercase tracking-wide text-faint">{children}</Text>;


/**
 * The account's email. An email is only ever attached after a one-time code proves it is the person's own (it can be
 * used to sign in, so it is never taken on trust). The address they gave when registering is offered as the starting
 * point; they confirm it with the code.
 */
function EmailSection() {
  const { user, refreshUser } = useSession();
  // What they typed, if anything; until then the address from their registration form is offered.
  const [typed, setTyped] = useState<string | null>(null);
  const [step, setStep] = useState<'enter' | 'code'>('enter');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const suggested = useSuggestedEmail(user);
  const email = typed ?? suggested;
  const fromForm = typed === null && !!suggested;

  if (user?.email) {
    return (
      <View>
        <Label>Email</Label>
        <LockedField value={user.email} verified />
      </View>
    );
  }

  const send = async () => {
    const e = email.trim().toLowerCase();
    if (!isEmail(e)) return setError('That doesn’t look like an email address');
    setBusy(true);
    setError('');
    try {
      const sent = await api.requestOtp(e, 'email');
      setTyped(e);
      if (DEV_TOOLS && sent.dev_otp) {
        setDevCode(sent.dev_otp);
        setCode(sent.dev_otp);
      }
      setStep('code');
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };

  const verify = async (entered = code) => {
    setBusy(true);
    setError('');
    try {
      await api.linkEmail(email, entered.trim());
      await refreshUser(); // the account now has it: the screen switches to the verified view
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <View className="gap-2">
      <Label>Email · not verified yet</Label>
      {step === 'enter' ? (
        <>
          <Field value={email} onChangeText={(t) => { setTyped(t); setError(''); }} placeholder="you@example.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" />
          <Text className="ml-2 text-xs text-faint">
            {fromForm ? 'This is the email from your registration. ' : ''}We’ll send a 6-digit code to confirm it’s yours.
          </Text>
          <Button label="Send code" variant="outline" busy={busy} disabled={!email.trim()} onPress={send} />
        </>
      ) : (
        <>
          <Text className="ml-2 text-sm text-muted">Enter the 6-digit code we sent to {email}.</Text>
          {devCode ? <Text className="ml-2 text-xs font-semibold text-brand-orange-dark">Dev code: {devCode}</Text> : null}
          <Field value={code} onChangeText={(t) => { const next = t.replace(/\D/g, '').slice(0, 6); setCode(next); setError(''); if (next.length === 6 && code.length < 6 && !busy) verify(next); }} placeholder="123456" keyboardType="number-pad" maxLength={6} textContentType="oneTimeCode" />
          <Button label="Verify email" busy={busy} disabled={code.length !== 6} onPress={() => verify()} />
          <Pressable onPress={() => { setStep('enter'); setCode(''); setDevCode(''); setError(''); }} hitSlop={8} className="items-center py-1">
            <Text className="text-sm font-bold text-brand-orange-dark">Use a different email</Text>
          </Pressable>
        </>
      )}
      {error ? <Text className="ml-2 text-xs font-semibold text-red-700">{error}</Text> : null}
    </View>
  );
}

/** The form inside the sheet. It mounts when the sheet opens, so it always starts from the saved details. */
/**
 * When our team sent an agent or rider registration back, the exact things to fix, right here in Edit profile.
 * Tapping one opens the registration on that step, with the field marked and the reason under it.
 */
function RegistrationFixes({ onClose }: { onClose: () => void }) {
  const { user } = useSession();
  const router = useRouter();
  const sentBack = (['agent', 'rider'] as const)
    .map((kind) => ({ kind, app: openApplication(user, kind) }))
    .filter(({ app }) => app?.status === 'changes_requested');
  if (sentBack.length === 0) return null;
  const open = (kind: 'agent' | 'rider', fix?: string) => {
    onClose();
    router.push({ pathname: '/apply', params: fix ? { role: kind, fix } : { role: kind } });
  };
  return (
    <>
      {sentBack.map(({ kind, app }) => {
        const flags = Object.entries(app?.flags ?? {});
        return (
          <View key={kind} className="gap-2 rounded-3xl border-2 border-brand-orange/60 bg-surface p-4">
            <Text className="text-base font-extrabold text-ink">
              Your {kind} registration: {flags.length ? `${flags.length} thing${flags.length === 1 ? '' : 's'} to fix` : 'please update it'}
            </Text>
            {flags.map(([key, why]) => (
              <Pressable
                key={key}
                onPress={() => open(kind, key)}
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
            {app?.review_note ? <Text className="text-sm leading-5 text-muted">{app.review_note}</Text> : null}
            <Button
              label={flags.length ? 'Fix and send again' : 'Update and send again'}
              onPress={() => open(kind, flags[0]?.[0])}
            />
          </View>
        );
      })}
    </>
  );
}

function Form({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  const { user, updateUser } = useSession();
  const realMarket = useAssignedMarket(user?.role === 'agent');
  const assignedMarket = realMarket;
  const customer = user?.role === 'customer';
  const [name, setName] = useState(user?.full_name ?? '');
  const [avatar, setAvatar] = useState<string | null>(user?.avatar_url ?? null);
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [place, setPlace] = useState<AddressValue>({ address: user?.default_delivery_address ?? '', landmark: user?.default_delivery_landmark ?? '', latitude: user?.default_delivery_latitude ?? null, longitude: user?.default_delivery_longitude ?? null });
  const [error, setError] = useState('');
  const agent = user?.role === 'agent';

  const changePhoto = async (source: 'camera' | 'library') => {
    setPicking(true);
    const uri = await pickPhoto(source, { front: true });
    setPicking(false);
    if (uri) setAvatar(uri);
  };

  const save = async () => {
    if (!name.trim()) return setError('Your name can’t be empty');
    setSaving(true);
    try {
      // Everything saves to the server. A new photo is uploaded first (to our image storage), and only its link is kept.
      const current = user?.avatar_url ?? null;
      const photoChanged = avatar !== current;
      const avatarUrl = photoChanged && avatar && !avatar.startsWith('http') ? await uploadImage(avatar) : avatar;
      await updateUser({ full_name: name.trim(), ...(photoChanged ? { avatar_url: avatarUrl } : {}), ...(customer ? { default_delivery_address: place.address.trim() || null, default_delivery_landmark: place.landmark.trim() || null, default_delivery_latitude: place.latitude, default_delivery_longitude: place.longitude } : {}) });
      onSaved?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  };

  return (
    <View className="gap-4">
      <View className="items-center gap-1">
        <Text className="text-2xl font-extrabold tracking-tight text-ink">
          Edit your <Text className="text-2xl font-extrabold tracking-tight text-brand-orange-dark">details</Text>
        </Text>
        <Text className="text-sm text-muted">{agent ? 'Customers see your name and photo on their orders.' : 'These are what your agent and rider see.'}</Text>
      </View>

      <RegistrationFixes onClose={onClose} />

      <View className="items-center gap-3">
        <View className="rounded-full bg-brand-orange/15 p-1.5">
          <Avatar uri={avatar} name={name || user?.full_name} className="h-24 w-24" />
        </View>
        <View className="w-full flex-row gap-2">
          <PhotoAction icon={CAMERA} label={picking ? 'Opening…' : 'Take photo'} disabled={picking} onPress={() => changePhoto('camera')} />
          <PhotoAction icon={IMAGE} label="Library" disabled={picking} onPress={() => changePhoto('library')} />
          {avatar ? <PhotoAction icon={TRASH} label="Remove" danger onPress={() => setAvatar(null)} /> : null}
        </View>
      </View>

      <View>
        <Label>Full name</Label>
        <Field value={name} onChangeText={(t) => { setName(t); setError(''); }} placeholder="Your name" autoCapitalize="words" textContentType="name" />
      </View>

      {user?.phone ? (
        <View>
          <Label>Phone</Label>
          <LockedField value={user.phone} verified />
          <Text className="ml-2 mt-1.5 text-xs text-faint">This is how you sign in, so it can&apos;t be changed here.</Text>
        </View>
      ) : null}

      <EmailSection />

      {agent && assignedMarket ? (
        <View>
          <Label>Assigned market</Label>
          <LockedField value={assignedMarket} />
          <View className="mt-2">
            <MarketChangeSection />
          </View>
        </View>
      ) : null}

      {customer ? (
        <View>
          <Label>Delivery address</Label>
          <AddressPicker value={place} onChange={setPlace} />
        </View>
      ) : null}

      {error ? <Text className="ml-2 text-xs font-semibold text-red-700">{error}</Text> : null}

      <View className="gap-2 pt-1">
        <Button label="Save changes" busy={saving} onPress={save} />
        <Pressable onPress={onClose} hitSlop={8} className="items-center py-2">
          <Text className="text-sm font-bold text-brand-orange-dark">Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Bottom sheet for editing your name and (for customers) your saved delivery address. */
export default function EditProfileSheet({ visible, onClose, onSaved }: { visible: boolean; onClose: () => void; /** Called after the details are saved (before the sheet closes). */ onSaved?: () => void }) {
  const bottomPad = useSheetBottomPad();
  const { maxHeight, onLayout } = useSheetSpace();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" onLayout={onLayout} className="flex-1">
        <Animated.View entering={FadeIn.duration(200)} className="flex-1 justify-end bg-black/40">
          <Pressable className="flex-1" onPress={onClose} accessibilityLabel="Close" />
          <Animated.View entering={SlideInDown.duration(320)} style={{ paddingBottom: bottomPad }} className="gap-4 rounded-t-[32px] bg-canvas px-5 pt-3">
            <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
            {visible ? (
              <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <Form onClose={onClose} onSaved={onSaved} />
              </ScrollView>
            ) : null}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
