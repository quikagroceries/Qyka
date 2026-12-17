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
import { api } from '@/lib/api';
import { deviceLabel } from '@/lib/device';
import { useSession } from '@/lib/session';
import { isEmail, isNgMobile } from '@/lib/validate';
import { DEV_TOOLS } from '@/lib/devFlags';

const ART = require('../../assets/illustrations/dispatch-rider.webp');

// The rider's door: a one-time code to their phone or email signs them in. Someone new gets an account and can then apply
// to ride from the next screen. In development builds the server returns the code so it can be filled in.
export default function SignIn() {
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

  const verify = async (entered = code) => {
    if (entered.length < 6) return setError('Enter the 6-digit code.');
    setBusy(true);
    setError('');
    try {
      const tokens = await api.verifyOtp(target, entered, { device_label: deviceLabel() });
      // Only signs in. Riders land on their jobs; anyone else lands on "this app is for riders", where applying is one tap,
      // so a customer or agent who opens this app by mistake never starts an application they didn't ask for.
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
              <Pressable
                onPress={() => setStep('identify')}
                hitSlop={10}
                accessibilityLabel="Back"
                className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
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
            <Text className="text-sm font-semibold text-brand-orange-dark">Qyka Rider</Text>
            <Text className="text-center text-[26px] font-extrabold leading-[32px] tracking-tight text-ink">{step === 'identify' ? "Let's get you riding" : 'Enter your code'}</Text>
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
                <CodeBoxes value={code} onChange={(c) => { setCode(c); setError(''); }} onComplete={verify} />
                {error ? <Text className="text-center text-sm font-semibold text-red-700">{error}</Text> : null}
                {DEV_TOOLS && devCode ? <Text className="text-center text-xs text-faint">Dev: the code is {devCode}</Text> : null}
                <Button label="Verify" busy={busy} onPress={() => verify()} />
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
            <Text className="text-sm text-muted">New here? Continue with your number, then apply to ride.</Text>
            <Text className="mt-4 max-w-[280px] text-center text-xs leading-5 text-faint">By continuing you agree to Qyka&apos;s Terms and Privacy Policy.</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
