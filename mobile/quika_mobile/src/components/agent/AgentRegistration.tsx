import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { AgreeCard, Bullet, ChoiceCard, FormCard, FormField, SaveStatus, UploadField } from '@/components/agent/formParts';
import GuarantorStep, { validateGuarantors, type Errors, type Guarantor } from '@/components/agent/GuarantorSection';
import RegistrationDone from '@/components/agent/RegistrationDone';
import SignStep, { validateSign } from '@/components/agent/SignStep';
import PhoneField, { formatNgPhone } from '@/components/auth/PhoneField';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import { Image } from '@/components/Image';
import StepDots from '@/components/StepDots';
import { Text } from '@/components/Text';
import { Button, Field, SafeAreaView } from '@/components/ui';
import DraftGate, { type ApplicationDraft } from '@/components/agent/DraftGate';
import { mapServerErrors, type ErrorTable } from '@/components/agent/serverErrors';
import { FixList, useSentBack } from '@/components/agent/SentBack';
import { ApiError, type ServerForm } from '@/lib/api';
import { useMarkets } from '@/lib/catalog';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { useApplicationDraft } from '@/lib/useApplicationDraft';
import { isEmail, isNgMobile, isNin, today } from '@/lib/validate';

const STEPS = ['Your details', 'Guarantors', 'Terms', 'Sign'];

type Form = {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  addressProof: string | null;
  nin: string;
  idPhoto: string | null;
  /** The chosen market's id. */
  market: string;
  selfie: string | null;
  g1: Guarantor;
  g2: Guarantor;
  agreeEngagement: boolean;
  agreePayment: boolean;
  agreeConduct: boolean;
  signature: string;
  date: string;
  agreeAll: boolean;
};
const REQUIRED = 'Required';

function validate(step: number, f: Form): Errors {
  const e: Errors = {};
  if (step === 0) {
    if (!f.fullName.trim()) e.fullName = REQUIRED;
    if (!f.phone.trim()) e.phone = REQUIRED;
    else if (!isNgMobile(f.phone)) e.phone = 'Enter a valid Nigerian mobile number';
    if (!f.email.trim()) e.email = REQUIRED;
    else if (!isEmail(f.email)) e.email = 'That doesn’t look like an email address';
    if (!f.address.trim()) e.address = REQUIRED;
    if (!f.addressProof) e.addressProof = 'Add a photo of a utility bill, or a picture that shows your address';
    if (!f.nin) e.nin = REQUIRED;
    else if (!isNin(f.nin)) e.nin = 'A NIN is exactly 11 digits';
    if (!f.idPhoto) e.idPhoto = 'Add a photo of your NIN card or slip, driver’s licence or voter’s card';
    if (!f.market) e.market = 'Choose the market you’ll shop in';
    if (!f.selfie) e.selfie = 'Take a recent selfie';
  }
  if (step === 1) Object.assign(e, validateGuarantors(f.g1, f.g2, f.phone));
  if (step === 2) {
    if (!f.agreeEngagement) e.agreeEngagement = 'Please accept to continue';
    if (!f.agreePayment) e.agreePayment = 'Please accept to continue';
    if (!f.agreeConduct) e.agreeConduct = 'Please accept to continue';
  }
  if (step === 3) Object.assign(e, validateSign(f, f.fullName));
  return e;
}

const toServer = (f: Form): ServerForm => ({
  full_name: f.fullName,
  phone: f.phone,
  email: f.email,
  address: f.address,
  address_proof: f.addressProof,
  nin: f.nin,
  id_document: f.idPhoto,
  selfie: f.selfie,
  market_id: f.market || null,
  guarantors: [f.g1, f.g2].map((g) => ({ name: g.name, phone: g.phone, relationship: g.relationship, address: g.address, address_proof: g.billPhoto })),
  agreements: { engagement: f.agreeEngagement, payment: f.agreePayment, conduct: f.agreeConduct },
  signature: { name: f.signature, date: f.date, agree_all: f.agreeAll },
});

/** The saved form (or an empty one) as the screen's own shape. Whatever hasn't been filled in yet starts from what we know about them. */
function fromServer(s: ServerForm, user: User | null): Form {
  const guarantor = (i: number): Guarantor => {
    const g = s.guarantors?.[i];
    return { name: g?.name ?? '', phone: g?.phone ?? '', relationship: g?.relationship ?? '', address: g?.address ?? '', billPhoto: g?.address_proof ?? null };
  };
  return {
    fullName: s.full_name ?? user?.full_name ?? '',
    phone: user?.phone ? formatNgPhone(user.phone) : (s.phone ?? ''),
    email: s.email ?? user?.email ?? '',
    address: s.address ?? user?.default_delivery_address ?? '',
    addressProof: s.address_proof ?? null,
    nin: s.nin ?? '',
    idPhoto: s.id_document ?? null,
    market: s.market_id ?? '',
    selfie: s.selfie ?? null,
    g1: guarantor(0),
    g2: guarantor(1),
    agreeEngagement: !!s.agreements?.engagement,
    agreePayment: !!s.agreements?.payment,
    agreeConduct: !!s.agreements?.conduct,
    signature: s.signature?.name ?? '',
    date: s.signature?.date ?? today(),
    agreeAll: !!s.signature?.agree_all,
  };
}

// Where each thing the server can complain about shows up here: [this form's key, the step it's on].
const ERROR_TABLE: ErrorTable = {
  full_name: ['fullName', 0], phone: ['phone', 0], email: ['email', 0], address: ['address', 0], address_proof: ['addressProof', 0],
  nin: ['nin', 0], id_document: ['idPhoto', 0], market_id: ['market', 0], selfie: ['selfie', 0],
  g1_name: ['g1Name', 1], g1_phone: ['g1Phone', 1], g1_relationship: ['g1Relationship', 1], g1_address: ['g1Address', 1], g1_address_proof: ['g1Bill', 1],
  g2_name: ['g2Name', 1], g2_phone: ['g2Phone', 1], g2_relationship: ['g2Relationship', 1], g2_address: ['g2Address', 1], g2_address_proof: ['g2Bill', 1],
  agree_engagement: ['agreeEngagement', 2], agree_payment: ['agreePayment', 2], agree_conduct: ['agreeConduct', 2],
  signature: ['signature', 3], date: ['date', 3], agree_all: ['agreeAll', 3],
};

/**
 * The shopping agent registration, in the order of the company's form: your details and ID, two guarantors, the terms (each
 * accepted on its own), then an e-signature. It lives on the server as a draft, saved as you type, so you can stop and
 * carry on later (even on another phone); sending it in puts it in front of our team for review.
 */
export default function AgentRegistration({ onExit, onDone }: { onExit: () => void; onDone: () => void }) {
  const draft = useApplicationDraft('agent');
  return <DraftGate draft={draft} onExit={onExit}>{(initial) => <AgentForm initial={initial} draft={draft} onExit={onExit} onDone={onDone} />}</DraftGate>;
}

function AgentForm({ initial, draft, onExit, onDone }: { initial: ServerForm; draft: ApplicationDraft; onExit: () => void; onDone: () => void }) {
  const { user } = useSession();
  const { markets } = useMarkets();
  const scroller = useRef<ScrollViewInstance>(null);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(false);
  const [f, setF] = useState<Form>(() => fromServer(initial, user));
  // What it was when opened: a part our team sent back counts as fixed once it differs from this.
  const [start] = useState<Form>(() => fromServer(initial, user));
  const sentBack = useSentBack('agent', ERROR_TABLE, start, f);
  const [step, setStep] = useState(sentBack.firstStep);
  const [submitting, setSubmitting] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState('');

  // Every change is saved to the server a moment later (not the very first render: nothing has changed yet).
  const untouched = useRef(true);
  useEffect(() => {
    if (untouched.current) {
      untouched.current = false;
      return;
    }
    draft.save(toServer(f));
  }, [f, draft.save]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setServerErrors({});
    setF((cur) => ({ ...cur, [k]: v }));
  };
  const setG = (k: 'g1' | 'g2', patch: Partial<Guarantor>) => {
    setServerErrors({});
    setF((cur) => ({ ...cur, [k]: { ...cur[k], ...patch } }));
  };

  // Errors only show once someone has tried to continue, then update live as they fix things.
  const errors = { ...(tried ? validate(step, f) : {}), ...sentBack.errors, ...serverErrors };
  const toTop = () => scroller.current?.scrollTo({ y: 0, animated: true });

  const next = async () => {
    if (Object.keys(validate(step, f)).length > 0) {
      setTried(true);
      toTop();
      return;
    }
    setTried(false);
    setSubmitError('');
    if (step < STEPS.length - 1) {
      void draft.flush().catch(() => undefined); // save what's been filled in so far
      setStep(step + 1);
      toTop();
      return;
    }
    setSubmitting(true);
    try {
      await draft.submit();
      setDone(true);
    } catch (e) {
      const err = e as ApiError;
      // The server checks everything again. If it found something, show it where it belongs and jump there.
      const { errors: found, firstStep } = mapServerErrors(err.fields, ERROR_TABLE);
      if (firstStep !== null) {
        setServerErrors(found);
        setStep(firstStep);
        setTried(true);
      }
      setSubmitError(firstStep !== null ? '' : err.message);
      toTop();
    } finally {
      setSubmitting(false);
    }
  };
  const back = () => {
    if (step === 0) onExit();
    else {
      setTried(false);
      setStep(step - 1);
      toTop();
    }
  };

  if (done) {
    return (
      <RegistrationDone
        name={f.fullName.trim().split(' ')[0]}
        assignLine={`You'll be assigned to ${markets.find((m) => m.id === f.market)?.name ?? 'your market'} and start shopping.`}
        onExit={onDone}
      />
    );
  }

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top']}>
      <OrderBackdrop />
      <ScrollView ref={scroller} contentContainerClassName="gap-5 px-5 pb-12 pt-3" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInUp.duration(450)} className="flex-row items-center justify-between">
          <Pressable onPress={back} hitSlop={10} accessibilityLabel="Back" className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
            <Text className="text-2xl text-ink">‹</Text>
          </Pressable>
          <StepDots labels={STEPS} index={step} onGo={(i) => { setTried(false); setStep(i); toTop(); }} />
          <View className="h-11 w-11" />
        </Animated.View>

        <SaveStatus state={draft.saveState} />

        <FixList items={sentBack.items} note={sentBack.note} onGo={(i) => { setTried(false); setStep(i); toTop(); }} />

        {submitError ? (
          <View className="rounded-2xl bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700">{submitError}</Text>
          </View>
        ) : null}

        {hasErrors ? (
          <View className="rounded-2xl bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700">A few things need your attention. They&apos;re marked below.</Text>
          </View>
        ) : null}

        {step === 0 ? (
          <>
            <Image source={require('../../../assets/illustrations/agent-apply.webp')} resizeMode="contain" className="h-44 w-full" />
            <View className="gap-1">
              <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">
                Become a shopping <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-brand-orange-dark">agent</Text>
              </Text>
              <Text className="text-sm leading-5 text-muted">Read each section carefully before you complete it. This sets out the terms on which you&apos;ll shop for Qyka customers.</Text>
            </View>

            <FormCard title="About you">
              <FormField label="Full name" error={errors.fullName}>
                <Field value={f.fullName} onChangeText={(t) => set('fullName', t)} placeholder="As on your ID" autoCapitalize="words" textContentType="name" />
              </FormField>
              <FormField label="Phone number" error={errors.phone}>
                <PhoneField value={f.phone} onChange={(t) => set('phone', t)} locked={!!user?.phone} />
              </FormField>
              <FormField label="Email address" error={errors.email}>
                <Field value={f.email} onChangeText={(t) => set('email', t)} placeholder="you@example.com" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" />
              </FormField>
            </FormCard>

            <FormCard title="Where you live" subtitle="We use this to confirm your address.">
              <FormField label="Residential address" error={errors.address}>
                <Field value={f.address} onChangeText={(t) => set('address', t)} placeholder="Street, area, landmark" multiline className="min-h-[88px]" textAlignVertical="top" />
              </FormField>
              <UploadField label="Proof of address" hint="A photo of a utility bill, or a picture that shows your address." purpose="address_proof" value={f.addressProof} onChange={(u) => set('addressProof', u)} error={errors.addressProof} />
            </FormCard>

            <FormCard title="Your identity" subtitle="Your NIN and a valid ID, so we know it's you.">
              <FormField label="NIN (National Identification Number)" error={errors.nin} hint="11 digits">
                <Field value={f.nin} onChangeText={(t) => set('nin', t.replace(/\D/g, '').slice(0, 11))} placeholder="12345678901" keyboardType="number-pad" maxLength={11} />
              </FormField>
              <UploadField label="NIN card, slip or valid ID" hint="Your NIN card or slip, a driver's licence or a voter's card." purpose="id_document" value={f.idPhoto} onChange={(u) => set('idPhoto', u)} error={errors.idPhoto} />
            </FormCard>

            <FormCard title="Your market" subtitle="You only see orders from the market you're assigned to.">
              <View className="gap-2">
                {markets.map((m) => (
                  <ChoiceCard key={m.id} label={m.name} selected={f.market === m.id} onPress={() => set('market', m.id)} />
                ))}
              </View>
              {errors.market ? <Text className="ml-2 text-xs font-semibold text-red-700">{errors.market}</Text> : null}
            </FormCard>

            <FormCard title="A recent selfie" subtitle="Taken now, facing the camera, so it matches your ID.">
              <UploadField selfie label="Selfie" purpose="selfie" value={f.selfie} onChange={(u) => set('selfie', u)} error={errors.selfie} />
            </FormCard>
          </>
        ) : null}

        {step === 1 ? <GuarantorStep g1={f.g1} g2={f.g2} onChange={setG} errors={errors} /> : null}

        {step === 2 ? (
          <>
            <View className="gap-1">
              <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">
                Please read <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-brand-orange-dark">carefully</Text>
              </Text>
              <Text className="text-sm leading-5 text-muted">Accept each section to continue.</Text>
            </View>

            <AgreeCard title="Nature of engagement" label="I understand and accept" checked={f.agreeEngagement} onToggle={() => set('agreeEngagement', !f.agreeEngagement)} error={errors.agreeEngagement}>
              <Text className="text-sm leading-5 text-muted">
                You&apos;re engaged as an <Text className="font-bold text-ink">independent contractor</Text>, not an employee of Qyka, and you&apos;re paid per completed order.
              </Text>
              <Text className="text-sm leading-5 text-muted">
                Your role is to shop for grocery items at your assigned market on behalf of Qyka customers, using the orders you receive in the Qyka agent app, and to hand completed orders to the assigned delivery courier.
              </Text>
            </AgreeCard>

            <AgreeCard title="Orders and payment" label="I understand and agree" checked={f.agreePayment} onToggle={() => set('agreePayment', !f.agreePayment)} error={errors.agreePayment}>
              <Text className="text-sm leading-5 text-muted">When you receive an order, here is what you do:</Text>
              <Bullet>Go to the shops in your assigned market and select the items as listed.</Bullet>
              <Bullet>Take a clear photo of each item with its price.</Bullet>
              <Bullet>Send the photo and price to the customer in the chat, for confirmation.</Bullet>
              <Bullet>Once they confirm, the app asks for the shop owner&apos;s account details and pays the shop owner directly.</Bullet>
              <Text className="text-sm font-bold leading-5 text-ink">You never receive, hold or transfer any money yourself, at any point.</Text>
            </AgreeCard>

            <AgreeCard title="What you must not do" label="I have read and agree" checked={f.agreeConduct} onToggle={() => set('agreeConduct', !f.agreeConduct)} error={errors.agreeConduct}>
              <Bullet>Send a photo or price that doesn&apos;t match what&apos;s actually available or being bought.</Bullet>
              <Bullet>Misrepresent the price of an item to the customer.</Bullet>
              <Bullet>Collect or ask for cash or any payment from a customer or shop owner, under any circumstances.</Bullet>
              <Bullet>Give false or incorrect shop owner account details.</Bullet>
              <Bullet>Delay or fail to send order photos or prices without telling Qyka.</Bullet>
              <Bullet>Substitute an item without the customer&apos;s or Qyka&apos;s approval.</Bullet>
              <Bullet>Share your agent login with anyone else.</Bullet>
              <Bullet>Do anything dishonest or fraudulent while doing your work.</Bullet>
              <Text className="text-sm leading-5 text-muted">
                If you do, Qyka may suspend or end your engagement straight away. Qyka may hold you and your named guarantors accountable for any resulting loss, and involve the police where needed.
              </Text>
            </AgreeCard>
          </>
        ) : null}

        {step === 3 ? <SignStep f={f} fullName={f.fullName} onChange={(patch) => setF((cur) => ({ ...cur, ...patch }))} errors={errors} agreement="Qyka Shopping Agent Agreement" /> : null}

        <View className="gap-2 pt-1">
          <Button label={step === STEPS.length - 1 ? 'Submit registration' : 'Continue'} busy={submitting} onPress={next} />
          {step > 0 ? (
            <Pressable onPress={back} hitSlop={8} className="items-center py-2">
              <Text className="text-sm font-bold text-brand-orange-dark">Back</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
