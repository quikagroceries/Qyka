import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import AuthBackdrop from '@/components/auth/AuthBackdrop';
import Logo from '@/components/Logo';
import ResendCode from '@/components/auth/ResendCode';
import CodeBoxes from '@/components/auth/CodeBoxes';
import PhoneField from '@/components/auth/PhoneField';
import { Button, Field, SafeAreaView } from '@/components/ui';
import { Text } from '@/components/Text';
import { api } from '@/lib/api';
import { deviceLabel } from '@/lib/device';
import { useSession } from '@/lib/session';
import { isEmail, isNgMobile } from '@/lib/validate';
import type { Role } from '@/lib/types';
import { DEV_TOOLS } from '@/lib/devFlags';

const ROLE_COPY: Record<string, { label: string; headline: string; art: number }> = {
  customer: { label: 'Customer', headline: 'Welcome back', art: require('../../assets/illustrations/person-shopping-list.webp') },
  agent: { label: 'Agent', headline: "Let's get you shopping the market", art: require('../../assets/illustrations/scene-agent-laptop-delivery.webp') },
  rider: { label: 'Rider', headline: "Let's get you riding", art: require('../../assets/illustrations/char-rider-scooter.webp') },
  shopkeeper: { label: 'Shopkeeper', headline: "Let's open your hub", art: require('../../assets/illustrations/map-pin-storefront.webp') },
};

// Real sign-in: a one-time code is sent to your phone or email, and verifying it signs you in. The account's own role decides
// which app opens. A brand-new account is always a customer; if an agent or rider option was picked on Welcome, the app
// then starts that application (see acceptTokens). In development builds the server returns the code so it can be filled in.
export default function SignIn() {
  const router = useRouter();
  const { role: roleParam } = useLocalSearchParams<{ role?: string }>();
  const picked = (roleParam && ROLE_COPY[roleParam] ? roleParam : 'customer') as Role;
  const copy = ROLE_COPY[picked];
  const { acceptTokens } = useSession();
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const [step, setStep] = useState<'identify' | 'code'>('identify');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [devCode, setDevCode] = useState('');

  // What gets sent to the server: +234 and the ten digits, or the email address.
  const target = mode === 'phone' ? `+234${identifier.replace(/\D/g, '')}` : identifier.trim();
  const valid = mode === 'phone' ? isNgMobile(identifier) : isEmail(identifier);

  // A second tap in the same instant would ask the server for two codes (two emails, only one of which works).
  const sending = useRef(false);
  const sendCode = async () => {
    if (sending.current) return;
    if (!valid) return setError(mode === 'phone' ? 'Enter a valid Nigerian mobile number.' : 'Enter a valid email address.');
    sending.current = true;
    setBusy(true);
    setError('');
    try {
      const sent = await api.requestOtp(target);
      if (DEV_TOOLS && sent.dev_otp) {
        setDevCode(sent.dev_otp);
        setCode(sent.dev_otp);
      }
      setStep('code');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const verify = async () => {
    if (code.length < 6) return setError('Enter the 6-digit code.');
    setBusy(true);
    setError('');
    try {
      const tokens = await api.verifyOtp(target, code, { device_label: deviceLabel() });
      // What they picked on Welcome ("I shop the market") opens that application, so they land on its dashboard.
      await acceptTokens(tokens, picked === 'agent' || picked === 'rider' ? { apply: picked } : undefined);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <AuthBackdrop />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <ScrollView contentContainerClassName="gap-6 px-5 pb-8 pt-6" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Animated.View entering={FadeInUp.duration(450)} className="flex-row items-center justify-between">
            <Pressable
              onPress={() => (step === 'code' ? setStep('identify') : router.canGoBack() ? router.back() : router.replace('/welcome'))}
              hitSlop={10}
              className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
              <Text className="text-2xl text-ink">‹</Text>
            </Pressable>
            <Logo height={34} />
            <View className="h-11 w-11" />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(80).duration(450)} className="items-center gap-2">
            <Image source={copy.art} resizeMode="contain" style={{ width: 200, height: 150 }} />
            {picked !== 'customer' ? <Text className="text-sm font-semibold text-brand-orange-dark">Signing in as a {copy.label.toLowerCase()}</Text> : null}
            <Text className="text-center text-[26px] font-extrabold leading-[32px] tracking-tight text-ink">{step === 'identify' ? copy.headline : 'Enter your code'}</Text>
            <Text className="max-w-[300px] text-center text-base leading-6 text-muted">
              {step === 'identify'
                ? mode === 'phone' ? "Enter your phone number and we'll text you a one-time code." : "Enter your email and we'll send you a one-time code."
                : `We sent a 6-digit code to ${identifier.trim() ? (mode === 'phone' ? `+234 ${identifier}` : identifier.trim()) : 'you'}.`}
            </Text>
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(160).duration(450)} className="gap-4">
            {step === 'identify' ? (
              <>
                <View className="gap-2">
                  {mode === 'phone' ? (
                    <PhoneField value={identifier} onChange={setIdentifier} />
                  ) : (
                    <Field
                      value={identifier}
                      onChangeText={setIdentifier}
                      placeholder="Email address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="email-address"
                      textContentType="emailAddress"
                    />
                  )}
                  <Pressable
                    onPress={() => {
                      setMode(mode === 'phone' ? 'email' : 'phone');
                      setIdentifier('');
                    }}
                    hitSlop={8}
                    className="self-end px-2">
                    <Text className="text-sm font-bold text-brand-orange-dark">{mode === 'phone' ? 'Use email' : 'Use phone'}</Text>
                  </Pressable>
                </View>
                {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}
                <Button label="Continue" busy={busy} onPress={sendCode} />
              </>
            ) : (
              <>
                <CodeBoxes value={code} onChange={(c) => { setCode(c); setError(''); }} />
                {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}
                {DEV_TOOLS && devCode ? <Text className="text-center text-xs text-faint">Dev: the code is {devCode}</Text> : null}
                <Button label="Verify" busy={busy} onPress={verify} />
                <ResendCode
                  onResend={async () => {
                    const sent = await api.requestOtp(target);
                    setError('');
                    setCode(DEV_TOOLS && sent.dev_otp ? sent.dev_otp : '');
                    if (DEV_TOOLS && sent.dev_otp) setDevCode(sent.dev_otp);
                  }}
                />
              </>
            )}
          </Animated.View>

          <View className="items-center gap-1">
            {picked === 'customer' ? (
              <View className="mb-6 flex-row items-center gap-1">
                <Text className="text-sm text-muted">New to Qyka?</Text>
                <Pressable onPress={() => router.push('/sign-up')} hitSlop={8}>
                  <Text className="text-sm font-bold text-brand-orange-dark">Create an account</Text>
                </Pressable>
              </View>
            ) : null}
            <Text className="text-sm text-muted">Not signing in as a {copy.label.toLowerCase()}?</Text>
            <View className="flex-row items-center gap-2">
              <Pressable onPress={() => router.dismissTo('/welcome')} hitSlop={8}>
                <Text className="text-sm font-bold text-brand-orange-dark">Choose a different option</Text>
              </Pressable>
              {picked !== 'shopkeeper' ? (
                <>
                  <Text className="text-sm text-faint">|</Text>
                  <Pressable onPress={() => router.replace({ pathname: '/sign-in', params: { role: 'shopkeeper' } })} hitSlop={8}>
                    <Text className="text-sm font-bold text-ink">Shopkeeper</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
            <Text className="mt-4 max-w-[280px] text-center text-xs leading-5 text-faint">By continuing you agree to Qyka&apos;s Terms and Privacy Policy.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
