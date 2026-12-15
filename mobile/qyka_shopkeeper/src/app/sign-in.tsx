import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { Image } from '@/components/Image';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import AuthBackdrop from '@/components/auth/AuthBackdrop';
import Logo from '@/components/Logo';
import ResendCode from '@/components/auth/ResendCode';
import CodeBoxes from '@/components/auth/CodeBoxes';
import PhoneField from '@/components/auth/PhoneField';
import { Button, Field, SafeAreaView } from '@/components/ui';
import { Text } from '@/components/Text';
import { api, type HubPurpose } from '@/lib/api';
import { deviceLabel } from '@/lib/device';
import { useSession } from '@/lib/session';
import { isEmail, isNgMobile } from '@/lib/validate';
import { DEV_TOOLS } from '@/lib/devFlags';

const ART = require('../../assets/illustrations/map-pin-storefront.webp');

// The hub's door, two ways in. Sign in: a one-time code to the phone or email of someone who runs (or has applied to run) a
// hub; the server refuses anyone else, so no stray accounts are made. Apply: anyone verifies their phone number the same
// way, and lands on the registration. In development builds the server returns the code so it can be filled in.
export default function SignIn() {
  const { acceptTokens } = useSession();
  const [purpose, setPurpose] = useState<HubPurpose>('sign_in');
  const applying = purpose === 'apply';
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
      const sent = await api.requestOtp(target, purpose);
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

  const verify = async (entered = code) => {
    if (entered.length < 6) return setError('Enter the 6-digit code.');
    setBusy(true);
    setError('');
    try {
      const tokens = await api.verifyOtp(target, entered, purpose, { device_label: deviceLabel() });
      await acceptTokens(tokens);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <AuthBackdrop />
      <KeyboardAvoidingView behavior="padding" className="flex-1">
        <ScrollView contentContainerClassName="gap-6 px-5 pb-8 pt-6" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Animated.View entering={FadeInUp.duration(450)} className="flex-row items-center justify-between">
            {step === 'code' ? (
              <Pressable onPress={() => setStep('identify')} hitSlop={10} className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
                <Text className="text-2xl text-ink">‹</Text>
              </Pressable>
            ) : (
              <View className="h-11 w-11" />
            )}
            <Logo height={34} />
            <View className="h-11 w-11" />
          </Animated.View>

          <Animated.View entering={FadeInDown.delay(80).duration(450)} className="items-center gap-2">
            <Image source={ART} resizeMode="contain" style={{ width: 200, height: 150 }} />
            <Text className="text-sm font-semibold text-brand-orange-dark">Qyka Hub</Text>
            <Text className="text-center text-[26px] font-extrabold leading-[32px] tracking-tight text-ink">
              {step === 'code' ? 'Enter your code' : applying ? 'Apply to run a hub' : "Let's open your hub"}
            </Text>
            <Text className="max-w-[300px] text-center text-base leading-6 text-muted">
              {step === 'identify'
                ? applying
                  ? "Start with your phone number. We'll text you a code to confirm it's yours."
                  : mode === 'phone' ? "Enter your phone number and we'll text you a one-time code." : "Enter your email and we'll send you a one-time code."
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
                  {applying ? null : (
                    <Pressable
                      onPress={() => {
                        setMode(mode === 'phone' ? 'email' : 'phone');
                        setIdentifier('');
                      }}
                      hitSlop={8}
                      className="self-end px-2">
                      <Text className="text-sm font-bold text-brand-orange-dark">{mode === 'phone' ? 'Use email' : 'Use phone'}</Text>
                    </Pressable>
                  )}
                </View>
                {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}
                <Button label="Continue" busy={busy} onPress={sendCode} />
              </>
            ) : (
              <>
                <CodeBoxes value={code} onChange={(c) => { setCode(c); setError(''); }} onComplete={verify} />
                {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}
                {DEV_TOOLS && devCode ? <Text className="text-center text-xs text-faint">Dev: the code is {devCode}</Text> : null}
                <Button label="Verify" busy={busy} onPress={() => verify()} />
                <ResendCode
                  onResend={async () => {
                    const sent = await api.requestOtp(target, purpose);
                    setError('');
                    setCode(DEV_TOOLS && sent.dev_otp ? sent.dev_otp : '');
                    if (DEV_TOOLS && sent.dev_otp) setDevCode(sent.dev_otp);
                  }}
                />
              </>
            )}
          </Animated.View>

          <View className="items-center gap-1">
            {step === 'identify' ? (
              <Pressable
                onPress={() => {
                  setPurpose(applying ? 'sign_in' : 'apply');
                  setMode('phone');
                  setIdentifier('');
                  setError('');
                }}
                hitSlop={8}
                accessibilityRole="button"
                className="mb-2 rounded-full border border-line bg-surface px-5 py-3 active:bg-sunken">
                <Text className="text-sm text-muted">
                  {applying ? 'Already run a hub? ' : 'New to Qyka Hub? '}
                  <Text className="text-sm font-bold text-brand-orange-dark">{applying ? 'Sign in' : 'Apply to run a hub'}</Text>
                </Text>
              </Pressable>
            ) : null}
            <Text className="max-w-[300px] text-center text-sm leading-5 text-muted">
              {applying ? 'To shop, or to work as an agent or rider, use the Qyka app instead.' : 'Use the phone number or email your hub is registered with.'}
            </Text>
            <Text className="mt-4 max-w-[280px] text-center text-xs leading-5 text-faint">By continuing you agree to Qyka&apos;s Terms and Privacy Policy.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
