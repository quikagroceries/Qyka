import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import AnglePhotos, { type AnglePhoto, type Slot } from '@/components/apply/AnglePhotos';
import DraftGate, { type ApplicationDraft } from '@/components/apply/DraftGate';
import { AgreeCard, Bullet, ChoiceCard, FormCard, FormField, SaveStatus, UploadField } from '@/components/apply/formParts';
import GuarantorStep, { validateGuarantors, type Errors, type Guarantor } from '@/components/apply/GuarantorSection';
import RegistrationDone from '@/components/apply/RegistrationDone';
import { mapServerErrors, type ErrorTable } from '@/components/apply/serverErrors';
import { FixList, useSentBack } from '@/components/apply/SentBack';
import SignStep, { validateSign } from '@/components/apply/SignStep';
import PhoneField, { formatNgPhone } from '@/components/auth/PhoneField';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import { Image } from '@/components/Image';
import StepDots from '@/components/StepDots';
import { Text } from '@/components/Text';
import { Button, Field, SafeAreaView } from '@/components/ui';
import { ApiError, type ServerForm } from '@/lib/api';
import { useMarkets } from '@/lib/catalog';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { useApplicationDraft } from '@/lib/useApplicationDraft';
import { isEmail, isNgMobile, isNin, today } from '@/lib/validate';

const STEPS = ['Your details', 'Your stall', 'Guarantors', 'Terms', 'Sign'];

// Keep in step with STALL_ANGLES in backend app/agent_applications/forms.py.
const STALL_SLOTS: Slot[] = [
  { id: 'front', label: 'Front of your stall', hint: 'Stand back so the whole stall and its sign (if any) are in view.', group: 'Outside' },
  { id: 'inside', label: 'Where orders would wait', hint: 'The shelf, corner or room where bags would be kept until a rider collects them.', group: 'Inside' },
];
// Keep in step with YEARS in forms.py.
const YEARS = [
  { id: '<1', label: 'Less than a year' },
  { id: '1-3', label: '1 to 3 years' },
  { id: '3-5', label: '3 to 5 years' },
  { id: '5+', label: 'More than 5 years' },
];

type Form = {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  addressProof: string | null;
  nin: string;
  idPhoto: string | null;
  selfie: string | null;
  /** The chosen market's id. */
  market: string;
  stallName: string;
  goods: string;
  location: string;
  years: string;
  storage: string;
  stallPhotos: Record<string, AnglePhoto | undefined>;
  g1: Guarantor;
  g2: Guarantor;
  agreeEngagement: boolean;
  agreeCustody: boolean;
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
    if (!f.selfie) e.selfie = 'Take a recent selfie';
  }
  if (step === 1) {
    if (!f.market) e.market = 'Choose the market your stall is in';
    if (!f.stallName.trim()) e.stallName = 'What’s your stall or shop called? (Your own name is fine)';
    if (!f.goods.trim()) e.goods = 'Tell us what you sell';
    if (!f.location.trim()) e.location = 'Tell us where your stall is in the market';
    if (!f.years) e.years = 'Choose how long you’ve traded there';
    if (!f.storage.trim()) e.storage = REQUIRED;
    if (STALL_SLOTS.some((s) => !f.stallPhotos[s.id])) e.stallPhotos = 'Take a photo of the front of your stall and one inside';
  }
  if (step === 2) Object.assign(e, validateGuarantors(f.g1, f.g2, f.phone));
  if (step === 3) {
    if (!f.agreeEngagement) e.agreeEngagement = 'Please accept to continue';
    if (!f.agreeCustody) e.agreeCustody = 'Please accept to continue';
    if (!f.agreeConduct) e.agreeConduct = 'Please accept to continue';
  }
  if (step === 4) Object.assign(e, validateSign(f, f.fullName));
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
  stall: {
    name: f.stallName,
    goods: f.goods,
    location: f.location,
    years: f.years || null,
    storage: f.storage,
    photos: Object.fromEntries(Object.entries(f.stallPhotos).flatMap(([angle, p]) => (p ? [[angle, p.id]] : []))),
  },
  guarantors: [f.g1, f.g2].map((g) => ({ name: g.name, phone: g.phone, relationship: g.relationship, address: g.address, address_proof: g.billPhoto })),
  agreements: { engagement: f.agreeEngagement, custody: f.agreeCustody, conduct: f.agreeConduct },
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
    address: s.address ?? '',
    addressProof: s.address_proof ?? null,
    nin: s.nin ?? '',
    idPhoto: s.id_document ?? null,
    selfie: s.selfie ?? null,
    market: s.market_id ?? '',
    stallName: s.stall?.name ?? '',
    goods: s.stall?.goods ?? '',
    location: s.stall?.location ?? '',
    years: s.stall?.years ?? '',
    storage: s.stall?.storage ?? '',
    stallPhotos: Object.fromEntries(Object.entries(s.stall?.photos ?? {}).map(([angle, id]) => [angle, { id }])),
    g1: guarantor(0),
    g2: guarantor(1),
    agreeEngagement: !!s.agreements?.engagement,
    agreeCustody: !!s.agreements?.custody,
    agreeConduct: !!s.agreements?.conduct,
    signature: s.signature?.name ?? '',
    date: s.signature?.date ?? today(),
    agreeAll: !!s.signature?.agree_all,
  };
}

// Where each thing the server can complain about shows up here: [this form's key, the step it's on].
const ERROR_TABLE: ErrorTable = {
  full_name: ['fullName', 0], phone: ['phone', 0], email: ['email', 0], address: ['address', 0], address_proof: ['addressProof', 0],
  nin: ['nin', 0], id_document: ['idPhoto', 0], selfie: ['selfie', 0],
  market_id: ['market', 1], stall_name: ['stallName', 1], stall_goods: ['goods', 1], stall_location: ['location', 1], stall_years: ['years', 1],
  stall_storage: ['storage', 1], stall_photos: ['stallPhotos', 1],
  g1_name: ['g1Name', 2], g1_phone: ['g1Phone', 2], g1_relationship: ['g1Relationship', 2], g1_address: ['g1Address', 2], g1_address_proof: ['g1Bill', 2],
  g2_name: ['g2Name', 2], g2_phone: ['g2Phone', 2], g2_relationship: ['g2Relationship', 2], g2_address: ['g2Address', 2], g2_address_proof: ['g2Bill', 2],
  agree_engagement: ['agreeEngagement', 3], agree_custody: ['agreeCustody', 3], agree_conduct: ['agreeConduct', 3],
  signature: ['signature', 4], date: ['date', 4], agree_all: ['agreeAll', 4],
};

/**
 * Applying to run a Qyka hub: your details and ID, your stall (with photos of it and where orders would wait), two
 * guarantors, the terms (each accepted on its own), then an e-signature. A hub keeps other people's goods, so this is as
 * thorough as the agent registration. It lives on the server as a draft, saved as you type; sending it in puts it in
 * front of our team, who call the guarantors and may visit the stall.
 */
export default function HubRegistration({ onExit, onDone }: { onExit: () => void; onDone: () => void }) {
  const draft = useApplicationDraft('shopkeeper');
  return <DraftGate draft={draft} onExit={onExit}>{(initial) => <HubForm initial={initial} draft={draft} onExit={onExit} onDone={onDone} />}</DraftGate>;
}

function HubForm({ initial, draft, onExit, onDone }: { initial: ServerForm; draft: ApplicationDraft; onExit: () => void; onDone: () => void }) {
  const { user } = useSession();
  const { markets } = useMarkets();
  const scroller = useRef<ScrollViewInstance>(null);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(false);
  const [f, setF] = useState<Form>(() => fromServer(initial, user));
  // What it was when opened: a part our team sent back counts as fixed once it differs from this.
  const [start] = useState<Form>(() => fromServer(initial, user));
  const sentBack = useSentBack(ERROR_TABLE, start, f);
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
    return <RegistrationDone name={f.fullName.trim().split(' ')[0]} market={markets.find((m) => m.id === f.market)?.name ?? 'your market'} onExit={onDone} />;
  }

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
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
            <Image source={require('../../../assets/illustrations/hub-apply.webp')} resizeMode="contain" className="h-44 w-full" />
            <View className="gap-1">
              <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">
                Run a Qyka <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-brand-orange-dark">hub</Text>
              </Text>
              <Text className="text-sm leading-5 text-muted">A hub keeps customers&apos; orders safe between the agent who shopped them and the rider who delivers them. Read each section carefully before you complete it.</Text>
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

            <FormCard title="Where you live" subtitle="Your home address, not the stall. We use this to confirm who you are.">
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

            <FormCard title="A recent selfie" subtitle="Taken now, facing the camera, so it matches your ID.">
              <UploadField selfie label="Selfie" purpose="selfie" value={f.selfie} onChange={(u) => set('selfie', u)} error={errors.selfie} />
            </FormCard>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <View className="gap-1">
              <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">
                Your <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-brand-orange-dark">stall</Text>
              </Text>
              <Text className="text-sm leading-5 text-muted">Your stall becomes the hub: agents bring orders here, and riders collect them.</Text>
            </View>

            <FormCard title="Your market">
              <View className="gap-2">
                {markets.map((m) => (
                  <ChoiceCard key={m.id} label={m.name} selected={f.market === m.id} onPress={() => set('market', m.id)} />
                ))}
              </View>
              {errors.market ? <Text className="ml-2 text-xs font-semibold text-red-700">{errors.market}</Text> : null}
            </FormCard>

            <FormCard title="About the stall">
              <FormField label="Stall or shop name" error={errors.stallName} hint="What people call it. Your own name is fine.">
                <Field value={f.stallName} onChangeText={(t) => set('stallName', t)} placeholder="e.g. Mama Tunde Provisions" autoCapitalize="words" />
              </FormField>
              <FormField label="What you sell" error={errors.goods}>
                <Field value={f.goods} onChangeText={(t) => set('goods', t)} placeholder="e.g. Provisions, grains, oil" />
              </FormField>
              <FormField label="Where it is in the market" error={errors.location} hint="The line or section, and a landmark agents can find.">
                <Field value={f.location} onChangeText={(t) => set('location', t)} placeholder="e.g. Line 4, opposite the mosque" multiline className="min-h-[72px]" textAlignVertical="top" />
              </FormField>
              <FormField label="How long you've traded there" error={errors.years}>
                <View className="gap-2">
                  {YEARS.map((y) => (
                    <ChoiceCard key={y.id} label={y.label} selected={f.years === y.id} onPress={() => set('years', y.id)} />
                  ))}
                </View>
              </FormField>
              <FormField label="Where orders would wait" error={errors.storage} hint="Safe, dry, off the floor and apart from your own goods.">
                <Field value={f.storage} onChangeText={(t) => set('storage', t)} placeholder="e.g. A lockable shelf at the back" multiline className="min-h-[72px]" textAlignVertical="top" />
              </FormField>
            </FormCard>

            <FormCard title="Photos of your stall" subtitle="Take each one now with the camera, at the stall. Gallery photos aren't accepted.">
              <AnglePhotos
                slots={STALL_SLOTS}
                photos={f.stallPhotos}
                onChange={(id, photo) => setF((cur) => ({ ...cur, stallPhotos: { ...cur.stallPhotos, [id]: photo ?? undefined } }))}
                error={errors.stallPhotos}
              />
            </FormCard>
          </>
        ) : null}

        {step === 2 ? <GuarantorStep g1={f.g1} g2={f.g2} onChange={setG} errors={errors} /> : null}

        {step === 3 ? (
          <>
            <View className="gap-1">
              <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">
                Please read <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-brand-orange-dark">carefully</Text>
              </Text>
              <Text className="text-sm leading-5 text-muted">Accept each section to continue.</Text>
            </View>

            <AgreeCard title="Nature of engagement" label="I understand and accept" checked={f.agreeEngagement} onToggle={() => set('agreeEngagement', !f.agreeEngagement)} error={errors.agreeEngagement}>
              <Text className="text-sm leading-5 text-muted">
                You run the hub as an <Text className="font-bold text-ink">independent business</Text>, not an employee of Qyka. You&apos;re paid a fee for every order that passes through your hub.
              </Text>
              <Text className="text-sm leading-5 text-muted">Your own trade carries on as normal. The hub is extra work done at your stall, using the Qyka Hub app.</Text>
            </AgreeCard>

            <AgreeCard title="Looking after orders" label="I understand and agree" checked={f.agreeCustody} onToggle={() => set('agreeCustody', !f.agreeCustody)} error={errors.agreeCustody}>
              <Text className="text-sm leading-5 text-muted">Customers&apos; goods are in your care from the moment you accept them. For every order:</Text>
              <Bullet>Check the bag against the list in the app when the agent drops it, and record anything missing or damaged straight away.</Bullet>
              <Bullet>Keep it safe, dry and apart from your own goods until it&apos;s collected.</Bullet>
              <Bullet>Hand it over only to the rider whose code matches in the app.</Bullet>
              <Text className="text-sm font-bold leading-5 text-ink">You never take money from a customer, agent or rider, at any point.</Text>
            </AgreeCard>

            <AgreeCard title="What you must not do" label="I have read and agree" checked={f.agreeConduct} onToggle={() => set('agreeConduct', !f.agreeConduct)} error={errors.agreeConduct}>
              <Bullet>Open a bag to take, swap or use anything in it.</Bullet>
              <Bullet>Sell, lend or give away goods that belong to an order.</Bullet>
              <Bullet>Confirm you received something that didn&apos;t arrive.</Bullet>
              <Bullet>Release an order without the rider&apos;s code, or to anyone else.</Bullet>
              <Bullet>Collect or ask for cash or any payment from anyone, under any circumstances.</Bullet>
              <Bullet>Share your Qyka Hub login, or let someone else run the hub without telling Qyka.</Bullet>
              <Text className="text-sm leading-5 text-muted">
                If you do, Qyka may pause or end your hub straight away. Qyka may hold you and your named guarantors accountable for any resulting loss, and involve the police where needed.
              </Text>
            </AgreeCard>
          </>
        ) : null}

        {step === 4 ? <SignStep f={f} fullName={f.fullName} onChange={(patch) => setF((cur) => ({ ...cur, ...patch }))} errors={errors} agreement="Qyka Hub Agreement" /> : null}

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
