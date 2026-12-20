import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import AnglePhotos, { type AnglePhoto, type Slot } from '@/components/agent/AnglePhotos';
import DraftGate, { type ApplicationDraft } from '@/components/agent/DraftGate';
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
import { mapServerErrors, type ErrorTable } from '@/components/agent/serverErrors';
import { FixList, useSentBack } from '@/components/agent/SentBack';
import { ApiError, type ServerForm } from '@/lib/api';
import { useMarkets } from '@/lib/catalog';
import { useSession } from '@/lib/session';
import type { User } from '@/lib/types';
import { useApplicationDraft } from '@/lib/useApplicationDraft';
import { isAccountNumber, isEmail, isLicenceNo, isNgMobile, isNin, isPlate, today } from '@/lib/validate';

const STEPS = ['Your details', 'Vehicle', 'Area & pay', 'Guarantors', 'Terms', 'Sign'];

const VEHICLES = [
  { id: 'bicycle', label: 'Bicycle', motor: false },
  { id: 'motorbike', label: 'Motorbike', motor: true },
  { id: 'keke', label: 'Tricycle (keke)', motor: true },
  { id: 'car', label: 'Car', motor: true },
] as const;
type VehicleId = (typeof VEHICLES)[number]['id'];

// Photos of the vehicle: the outside from every side (the diagonal corners catch dents and damage the straight-on shots miss),
// and the inside, where the order actually rides.
const out = (id: string, label: string, hint: string): Slot => ({ id, label, hint, group: 'Outside' });
const inn = (id: string, label: string, hint: string): Slot => ({ id, label, hint, group: 'Inside' });

const ANGLES: Record<VehicleId, Slot[]> = {
  car: [
    out('front', 'Front', 'Straight on, whole car'),
    out('back', 'Back', 'Straight on, plate showing'),
    out('left', 'Left side', 'Side on, whole car'),
    out('right', 'Right side', 'Side on, whole car'),
    out('frontLeft', 'Front-left corner', 'From the diagonal'),
    out('backRight', 'Back-right corner', 'From the diagonal'),
    out('plate', 'Plate close-up', 'Number clear'),
    out('tyre', 'Tyre close-up', 'Show the tread'),
    inn('dash', 'Dashboard', 'Show the mileage'),
    inn('front-seats', 'Front seats', 'Both seats'),
    inn('back-seat', 'Back seat', 'Whole seat'),
    inn('boot', 'Boot', 'Open, where goods go'),
  ],
  motorbike: [
    out('front', 'Front', 'Straight on, whole bike'),
    out('back', 'Back', 'Straight on, plate showing'),
    out('left', 'Left side', 'Side on, whole bike'),
    out('right', 'Right side', 'Side on, whole bike'),
    out('frontLeft', 'Front-left corner', 'From the diagonal'),
    out('backRight', 'Back-right corner', 'From the diagonal'),
    out('plate', 'Plate close-up', 'Number clear'),
    inn('dash', 'Handlebar and meter', 'Show the mileage'),
    inn('box', 'Delivery box', 'Open, inside showing'),
  ],
  keke: [
    out('front', 'Front', 'Straight on, whole keke'),
    out('back', 'Back', 'Straight on, plate showing'),
    out('left', 'Left side', 'Side on, whole keke'),
    out('right', 'Right side', 'Side on, whole keke'),
    out('frontLeft', 'Front-left corner', 'From the diagonal'),
    out('backRight', 'Back-right corner', 'From the diagonal'),
    out('plate', 'Plate close-up', 'Number clear'),
    inn('cabin', 'Passenger area', 'Seats and floor, where goods go'),
    inn('driver', 'Driver seat and meter', 'Show the mileage'),
  ],
  bicycle: [
    out('front', 'Front', 'Straight on, whole bike'),
    out('back', 'Back', 'Straight on, whole bike'),
    out('left', 'Left side', 'Side on, whole bike'),
    out('right', 'Right side', 'Side on, whole bike'),
    inn('carrier', 'Carrier or bag', 'Where the order will ride'),
  ],
};
const anglesFor = (v: VehicleId | ''): Slot[] => (v ? ANGLES[v] : []);

type Form = {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  addressProof: string | null;
  nin: string;
  idPhoto: string | null;
  selfie: string | null;
  emergencyName: string;
  emergencyPhone: string;
  emergencyRelationship: string;
  vehicle: VehicleId | '';
  plate: string;
  vehiclePhotos: Record<string, AnglePhoto | undefined>;
  licenceNo: string;
  licencePhoto: string | null;
  papersPhoto: string | null;
  /** The id of the market whose hub they collect from. */
  hub: string;
  areas: string;
  bank: string;
  accountNumber: string;
  accountName: string;
  g1: Guarantor;
  g2: Guarantor;
  agreeEngagement: boolean;
  agreeJob: boolean;
  agreeConduct: boolean;
  signature: string;
  date: string;
  agreeAll: boolean;
};

const REQUIRED = 'Required';
const isMotor = (v: VehicleId | '') => VEHICLES.find((x) => x.id === v)?.motor ?? false;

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
    if (!f.emergencyName.trim()) e.emergencyName = REQUIRED;
    if (!f.emergencyPhone.trim()) e.emergencyPhone = REQUIRED;
    else if (!isNgMobile(f.emergencyPhone)) e.emergencyPhone = 'Enter a valid Nigerian mobile number';
    if (!f.emergencyRelationship.trim()) e.emergencyRelationship = REQUIRED;
  }
  if (step === 1) {
    if (!f.vehicle) e.vehicle = 'Choose how you’ll ride';
    if (isMotor(f.vehicle)) {
      if (!f.plate.trim()) e.plate = REQUIRED;
      else if (!isPlate(f.plate)) e.plate = 'Enter the plate number as it appears on the vehicle';
      if (!f.licenceNo.trim()) e.licenceNo = REQUIRED;
      else if (!isLicenceNo(f.licenceNo)) e.licenceNo = "12 letters and numbers, like ABC12345DE67";
      if (!f.licencePhoto) e.licencePhoto = 'Add a photo of your driver’s licence';
      if (!f.papersPhoto) e.papersPhoto = 'Add a photo of the vehicle papers';
    }
    if (f.vehicle && anglesFor(f.vehicle).some((a) => !f.vehiclePhotos[a.id])) e.vehiclePhotos = 'Take a photo from every angle shown';
  }
  if (step === 2) {
    if (!f.hub) e.hub = 'Choose the hub you’ll collect from';
    if (!f.areas.trim()) e.areas = 'Tell us the areas you can deliver to';
    if (!f.bank.trim()) e.bank = REQUIRED;
    if (!f.accountNumber) e.accountNumber = REQUIRED;
    else if (!isAccountNumber(f.accountNumber)) e.accountNumber = 'An account number is exactly 10 digits';
    if (!f.accountName.trim()) e.accountName = REQUIRED;
  }
  if (step === 3) Object.assign(e, validateGuarantors(f.g1, f.g2, f.phone));
  if (step === 4) {
    if (!f.agreeEngagement) e.agreeEngagement = 'Please accept to continue';
    if (!f.agreeJob) e.agreeJob = 'Please accept to continue';
    if (!f.agreeConduct) e.agreeConduct = 'Please accept to continue';
  }
  if (step === 5) Object.assign(e, validateSign(f, f.fullName));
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
  market_id: f.hub || null,
  emergency_contact: { name: f.emergencyName, phone: f.emergencyPhone, relationship: f.emergencyRelationship },
  vehicle: {
    type: f.vehicle || null,
    plate: f.plate,
    licence_number: f.licenceNo,
    licence_photo: f.licencePhoto,
    papers_photo: f.papersPhoto,
    photos: Object.fromEntries(Object.entries(f.vehiclePhotos).flatMap(([angle, p]) => (p ? [[angle, p.id]] : []))),
  },
  areas: f.areas,
  bank: { bank_name: f.bank, account_number: f.accountNumber, account_name: f.accountName },
  guarantors: [f.g1, f.g2].map((g) => ({ name: g.name, phone: g.phone, relationship: g.relationship, address: g.address, address_proof: g.billPhoto })),
  agreements: { engagement: f.agreeEngagement, job: f.agreeJob, conduct: f.agreeConduct },
  signature: { name: f.signature, date: f.date, agree_all: f.agreeAll },
});

/** The saved form (or an empty one) as the screen's own shape. Whatever hasn't been filled in yet starts from what we know about them. */
function fromServer(s: ServerForm, user: User | null): Form {
  const guarantor = (i: number): Guarantor => {
    const g = s.guarantors?.[i];
    return { name: g?.name ?? '', phone: g?.phone ?? '', relationship: g?.relationship ?? '', address: g?.address ?? '', billPhoto: g?.address_proof ?? null };
  };
  const vehicle = VEHICLES.find((v) => v.id === s.vehicle?.type)?.id ?? '';
  return {
    fullName: s.full_name ?? user?.full_name ?? '',
    phone: user?.phone ? formatNgPhone(user.phone) : (s.phone ?? ''),
    email: s.email ?? user?.email ?? '',
    address: s.address ?? user?.default_delivery_address ?? '',
    addressProof: s.address_proof ?? null,
    nin: s.nin ?? '',
    idPhoto: s.id_document ?? null,
    selfie: s.selfie ?? null,
    emergencyName: s.emergency_contact?.name ?? '',
    emergencyPhone: s.emergency_contact?.phone ?? '',
    emergencyRelationship: s.emergency_contact?.relationship ?? '',
    vehicle,
    plate: s.vehicle?.plate ?? '',
    // A photo taken on another phone has no local copy: it shows as "Added".
    vehiclePhotos: Object.fromEntries(Object.entries(s.vehicle?.photos ?? {}).map(([angle, id]) => [angle, { id }])),
    licenceNo: s.vehicle?.licence_number ?? '',
    licencePhoto: s.vehicle?.licence_photo ?? null,
    papersPhoto: s.vehicle?.papers_photo ?? null,
    hub: s.market_id ?? '',
    areas: s.areas ?? '',
    bank: s.bank?.bank_name ?? '',
    accountNumber: s.bank?.account_number ?? '',
    accountName: s.bank?.account_name ?? '',
    g1: guarantor(0),
    g2: guarantor(1),
    agreeEngagement: !!s.agreements?.engagement,
    agreeJob: !!s.agreements?.job,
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
  emergency_name: ['emergencyName', 0], emergency_phone: ['emergencyPhone', 0], emergency_relationship: ['emergencyRelationship', 0],
  vehicle: ['vehicle', 1], plate: ['plate', 1], licence_number: ['licenceNo', 1], licence_photo: ['licencePhoto', 1], papers_photo: ['papersPhoto', 1], vehicle_photos: ['vehiclePhotos', 1],
  market_id: ['hub', 2], areas: ['areas', 2], bank: ['bank', 2], account_number: ['accountNumber', 2], account_name: ['accountName', 2],
  g1_name: ['g1Name', 3], g1_phone: ['g1Phone', 3], g1_relationship: ['g1Relationship', 3], g1_address: ['g1Address', 3], g1_address_proof: ['g1Bill', 3],
  g2_name: ['g2Name', 3], g2_phone: ['g2Phone', 3], g2_relationship: ['g2Relationship', 3], g2_address: ['g2Address', 3], g2_address_proof: ['g2Bill', 3],
  agree_engagement: ['agreeEngagement', 4], agree_job: ['agreeJob', 4], agree_conduct: ['agreeConduct', 4],
  signature: ['signature', 5], date: ['date', 5], agree_all: ['agreeAll', 5],
};

/**
 * The delivery rider registration: your details and ID, your vehicle and papers, where you'll ride and how you're paid,
 * two guarantors, the terms (each accepted on its own), then an e-signature. It lives on the server as a draft, saved as you
 * type, so you can stop and carry on later (even on another phone); sending it in puts it in front of our team for review.
 */
export default function RiderRegistration({ onExit, onDone }: { onExit: () => void; onDone: () => void }) {
  const draft = useApplicationDraft('rider');
  return <DraftGate draft={draft} onExit={onExit}>{(initial) => <RiderForm initial={initial} draft={draft} onExit={onExit} onDone={onDone} />}</DraftGate>;
}

function RiderForm({ initial, draft, onExit, onDone }: { initial: ServerForm; draft: ApplicationDraft; onExit: () => void; onDone: () => void }) {
  const { user } = useSession();
  const { markets } = useMarkets();
  const scroller = useRef<ScrollViewInstance>(null);
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(false);
  const [f, setF] = useState<Form>(() => fromServer(initial, user));
  // What it was when opened: a part our team sent back counts as fixed once it differs from this.
  const [start] = useState<Form>(() => fromServer(initial, user));
  const sentBack = useSentBack('rider', ERROR_TABLE, start, f);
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
        assignLine={`You'll collect from ${markets.find((m) => m.id === f.hub)?.name ?? 'your hub'} and start delivering.`}
        onExit={onDone}
      />
    );
  }

  const motor = isMotor(f.vehicle);
  const hasErrors = Object.keys(errors).length > 0;
  const heading = (top: string, accent: string, body: string) => (
    <View className="gap-1">
      <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">
        {top} <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-brand-orange-dark">{accent}</Text>
      </Text>
      <Text className="text-sm leading-5 text-muted">{body}</Text>
    </View>
  );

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
            <Image source={require('../../../assets/illustrations/rider-apply.webp')} resizeMode="contain" className="h-44 w-full" />
            {heading('Become a delivery', 'rider', 'Read each section carefully before you complete it. This sets out the terms on which you will deliver for Qyka customers.')}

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

            <FormCard title="A recent selfie" subtitle="Taken now, facing the camera, so it matches your ID.">
              <UploadField selfie label="Selfie" purpose="selfie" value={f.selfie} onChange={(u) => set('selfie', u)} error={errors.selfie} />
            </FormCard>

            <FormCard title="Emergency contact" subtitle="Someone we can reach if something happens while you're on the road.">
              <FormField label="Full name" error={errors.emergencyName}>
                <Field value={f.emergencyName} onChangeText={(t) => set('emergencyName', t)} placeholder="Their full name" autoCapitalize="words" />
              </FormField>
              <FormField label="Phone number" error={errors.emergencyPhone}>
                <PhoneField value={f.emergencyPhone} onChange={(t) => set('emergencyPhone', t)} />
              </FormField>
              <FormField label="Relationship to you" error={errors.emergencyRelationship}>
                <Field value={f.emergencyRelationship} onChangeText={(t) => set('emergencyRelationship', t)} placeholder="e.g. Spouse, parent, sibling" autoCapitalize="sentences" />
              </FormField>
            </FormCard>
          </>
        ) : null}

        {step === 1 ? (
          <>
            {heading('Your', 'vehicle', 'How you ride, and the papers that go with it.')}

            <FormCard title="How will you ride?">
              <View className="gap-2">
                {VEHICLES.map((v) => (
                  <ChoiceCard key={v.id} label={v.label} selected={f.vehicle === v.id} onPress={() => set('vehicle', v.id)} />
                ))}
              </View>
              {errors.vehicle ? <Text className="ml-2 text-xs font-semibold text-red-700">{errors.vehicle}</Text> : null}
            </FormCard>

            {f.vehicle ? (
              <FormCard title="Photos of your vehicle" subtitle="Outside from every side, including the corners, and inside where the order rides. Take each one now with the camera. Gallery photos aren't accepted.">
                <AnglePhotos
                  slots={anglesFor(f.vehicle)}
                  photos={f.vehiclePhotos}
                  onChange={(id, photo) => setF((cur) => ({ ...cur, vehiclePhotos: { ...cur.vehiclePhotos, [id]: photo ?? undefined } }))}
                  error={errors.vehiclePhotos}
                />
              </FormCard>
            ) : null}

            {f.vehicle && motor ? (
              <FormCard title="Your vehicle details" subtitle="Your plate, licence and papers are checked before your first delivery.">
                <FormField label="Plate number" error={errors.plate}>
                  <Field value={f.plate} onChangeText={(t) => set('plate', t.toUpperCase())} placeholder="e.g. ABC 123 DE" autoCapitalize="characters" autoCorrect={false} maxLength={12} />
                </FormField>
                <FormField label="Driver's licence number" hint="12 letters and numbers, as printed on your licence" error={errors.licenceNo}>
                  <Field value={f.licenceNo} onChangeText={(t) => set('licenceNo', t.toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 16))} placeholder="ABC12345DE67" autoCapitalize="characters" autoCorrect={false} />
                </FormField>
                <UploadField label="Driver's licence" hint="A clear photo of the front of your licence." purpose="drivers_licence" value={f.licencePhoto} onChange={(u) => set('licencePhoto', u)} error={errors.licencePhoto} />
                <UploadField label="Vehicle papers" hint="The registration papers for this vehicle." purpose="vehicle_papers" value={f.papersPhoto} onChange={(u) => set('papersPhoto', u)} error={errors.papersPhoto} />
              </FormCard>
            ) : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            {heading('Where you ride and how you', 'get paid', 'We match jobs to your hub and area, and pay you per delivery.')}

            <FormCard title="Your hub" subtitle="Where you collect orders from.">
              <View className="gap-2">
                {markets.map((m) => (
                  <ChoiceCard key={m.id} label={m.name} selected={f.hub === m.id} onPress={() => set('hub', m.id)} />
                ))}
              </View>
              {errors.hub ? <Text className="ml-2 text-xs font-semibold text-red-700">{errors.hub}</Text> : null}
              <FormField label="Areas you can deliver to" error={errors.areas} hint="List the areas, separated by commas.">
                <Field value={f.areas} onChangeText={(t) => set('areas', t)} placeholder="e.g. Wuse, Garki, Maitama" multiline className="min-h-[72px]" textAlignVertical="top" />
              </FormField>
            </FormCard>

            <FormCard title="Where we pay you" subtitle="Your earnings go to this bank account.">
              <FormField label="Bank" error={errors.bank}>
                <Field value={f.bank} onChangeText={(t) => set('bank', t)} placeholder="e.g. GTBank, Access, OPay" autoCapitalize="words" />
              </FormField>
              <FormField label="Account number" error={errors.accountNumber} hint="10 digits">
                <Field value={f.accountNumber} onChangeText={(t) => set('accountNumber', t.replace(/\D/g, '').slice(0, 10))} placeholder="0123456789" keyboardType="number-pad" maxLength={10} />
              </FormField>
              <FormField label="Account name" error={errors.accountName} hint="As it appears on the account">
                <Field value={f.accountName} onChangeText={(t) => set('accountName', t)} placeholder="Name on the account" autoCapitalize="words" />
              </FormField>
            </FormCard>
          </>
        ) : null}

        {step === 3 ? <GuarantorStep g1={f.g1} g2={f.g2} onChange={setG} errors={errors} /> : null}

        {step === 4 ? (
          <>
            {heading('Please read', 'carefully', 'Accept each section to continue.')}

            <AgreeCard title="Nature of engagement" label="I understand and accept" checked={f.agreeEngagement} onToggle={() => set('agreeEngagement', !f.agreeEngagement)} error={errors.agreeEngagement}>
              <Text className="text-sm leading-5 text-muted">
                You&apos;re engaged as an <Text className="font-bold text-ink">independent contractor</Text>, not an employee of Qyka, and you&apos;re paid a fixed fee per completed delivery.
              </Text>
              <Text className="text-sm leading-5 text-muted">
                Your role is to collect orders from your assigned hub and deliver them safely to the customer&apos;s address, using the jobs you claim in the Qyka rider app.
              </Text>
            </AgreeCard>

            <AgreeCard title="How a delivery works" label="I understand and agree" checked={f.agreeJob} onToggle={() => set('agreeJob', !f.agreeJob)} error={errors.agreeJob}>
              <Bullet>Claim a job, then go to the hub and show the shopkeeper your pickup code.</Bullet>
              <Bullet>Take a photo of the order as you collect it. The time and place are saved with it.</Bullet>
              <Bullet>Take the order straight to the customer&apos;s address.</Bullet>
              <Bullet>At the door, ask for the customer&apos;s code, hand over the order, and take a photo of it.</Bullet>
              <Text className="text-sm font-bold leading-5 text-ink">You never collect cash or any payment from the customer, the shop owner or the hub.</Text>
            </AgreeCard>

            <AgreeCard title="What you must not do" label="I have read and agree" checked={f.agreeConduct} onToggle={() => set('agreeConduct', !f.agreeConduct)} error={errors.agreeConduct}>
              <Bullet>Open, tamper with or swap any part of an order.</Bullet>
              <Bullet>Hand an order to anyone without the customer&apos;s code.</Bullet>
              <Bullet>Collect or ask for cash or any payment from a customer, shop owner or the hub.</Bullet>
              <Bullet>Take a job and then delay or abandon it without telling Qyka.</Bullet>
              <Bullet>Take photos that don&apos;t show the order, or at the wrong place.</Bullet>
              <Bullet>Share your rider login with anyone else.</Bullet>
              <Bullet>Do anything dishonest or fraudulent while doing your work.</Bullet>
              <Text className="text-sm leading-5 text-muted">
                If you do, Qyka may suspend or end your engagement straight away. Qyka may hold you and your named guarantors accountable for any resulting loss, and involve the police where needed.
              </Text>
            </AgreeCard>
          </>
        ) : null}

        {step === 5 ? <SignStep f={f} fullName={f.fullName} onChange={(patch) => setF((cur) => ({ ...cur, ...patch }))} errors={errors} agreement="Qyka Delivery Rider Agreement" /> : null}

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
