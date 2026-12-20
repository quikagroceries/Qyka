import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ImageSourcePropType } from 'react-native';
import { Image } from '@/components/Image';
import Svg, { Path } from 'react-native-svg';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { Text } from '@/components/Text';

import PageHeader from '@/components/PageHeader';
import SegmentedToggle from '@/components/SegmentedToggle';
import AddressPicker, { EMPTY_ADDRESS, type AddressValue } from '@/components/AddressPicker';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import FlowSteps, { type FlowStepKey } from '@/components/customer/FlowSteps';
import { Button, Card, Field, Float, ItemArt, SafeAreaView, SectionHeader } from '@/components/ui';
import { naira, shortId } from '@/lib/format';
import { parseListLine } from '@/lib/parseListLine';
import { api } from '@/lib/api';
import EditProfileSheet from '@/components/EditProfileSheet';
import PhoneField, { formatNgPhone } from '@/components/auth/PhoneField';
import { VoiceNotePlayer, VoiceNoteRecorder, type RecordedNote } from '@/components/VoiceNote';
import { notice } from '@/lib/dialog';
import { pickPhoto } from '@/lib/pickPhoto';
import { listDraft } from '@/lib/listDraft';
import { clock, marketOpenNow, useMarkets, usePricing } from '@/lib/catalog';
import { orderStore } from '@/lib/orderStore';
import { useSession } from '@/lib/session';
import { useSignInPrompt } from '@/lib/signInPrompt';
import type { AgentOrder, Market } from '@/lib/types';

const MIN_ADDRESS = 8;

type Row = { item: string; price: string; qty: string; note: string };
const blank = (): Row => ({ item: '', price: '', qty: '', note: '' });

/**
 * "Order again": a past order's list as editable rows. Each item keeps its quantity and note, and its price is what
 * was actually paid last time (or the price the customer gave, if it wasn't bought), as a guide for the estimate.
 * The voice-note stand-in item is left out: if the agent wrote the list up, those items are what get copied.
 */
function rowsFrom(order: AgentOrder): Row[] {
  return order.items
    .filter((it) => it.description !== VOICE_ITEM && it.description !== PHOTO_ITEM)
    .map((it) => {
      const paid = Number(it.confirmed_price ?? it.listed_price ?? 0);
      return { item: it.description, qty: it.quantity != null ? String(it.quantity) : '', price: paid > 0 ? String(Math.round(paid)) : '', note: it.requested_note ?? '' };
    });
}

const PENCIL = ['M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z', 'm15 5 4 4'];
const LIST = ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'];
const PERSON = ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z'];
const GIFT = ['M20 12v10H4V12', 'M2 7h20v5H2z', 'M12 22V7', 'M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z', 'M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z'];
const MIC = ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'];
// A spoken list reaches the server as one budget item; the agent writes up the real items as they shop.
const VOICE_ITEM = 'Everything in my voice note';
// A photographed list works the same way: one budget item, and the agent reads the photos and writes the items up.
const PHOTO_ITEM = 'Everything in my list photo';
const MAX_LIST_PHOTOS = 3;
const TAG = ['M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z', 'M7.5 7.5h.01'];
const CAMERA = ['M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z', 'M15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z'];

// Each step opens with an illustration and a two-tone headline, like the intro and welcome pages.
const COPY: Record<FlowStepKey, { art: ImageSourcePropType; top: string; accent: string }> = {
  list: { art: require('../../../../../assets/illustrations/step-write-list.webp'), top: 'What do you need', accent: 'from the market?' },
  market: { art: require('../../../../../assets/illustrations/shopper-agent.webp'), top: 'Pick your', accent: 'market' },
  address: { art: require('../../../../../assets/illustrations/location-permission.webp'), top: 'Where should we', accent: 'deliver?' },
  quote: { art: require('../../../../../assets/illustrations/grocery-basket.webp'), top: "Here's your", accent: 'estimate' },
};
const MARKET_TILES: { art: ImageSourcePropType; tint: string }[] = [
  { art: require('../../../../../assets/illustrations/market-stall-produce.webp'), tint: 'bg-brand-orange/15' },
  { art: require('../../../../../assets/illustrations/market-cart-vendor.webp'), tint: 'bg-brand-green/15' },
  { art: require('../../../../../assets/illustrations/vendor-stall-pantry-jars.webp'), tint: 'bg-brand-orange/15' },
];

// The same four steps as the web: your list, the market, where to deliver,
// then the estimate. State lives here so going back never loses anything.
export default function NewOrder() {
  const router = useRouter();
  // ?again=<order id>&at=<tap time>: each tap of "Order again" copies once, even for the same order twice.
  const { again, at } = useLocalSearchParams<{ again?: string; at?: string }>();
  const copiedTap = useRef<string | null>(null);
  const { user, guest } = useSession();
  const [askingName, setAskingName] = useState(false);
  const askToSignIn = useSignInPrompt();
  const pricing = usePricing();
  const { markets, loading: marketsLoading, error: marketsError, retry: retryMarkets } = useMarkets();

  const [step, setStep] = useState<FlowStepKey>('list');
  const [mode, setMode] = useState<'freetext' | 'voice' | 'photo' | 'detailed'>('freetext');
  const [note, setNote] = useState<RecordedNote | null>(null);
  // Photos of a handwritten list, on this phone until the order is placed (up to three pages).
  const [listPhotos, setListPhotos] = useState<string[]>([]);
  const [pickingPhoto, setPickingPhoto] = useState<'camera' | 'library' | null>(null);
  const addListPhoto = async (source: 'camera' | 'library') => {
    setPickingPhoto(source);
    const uri = await pickPhoto(source, { devFallback: true });
    setPickingPhoto(null);
    if (uri) setListPhotos((cur) => [...cur, uri].slice(0, MAX_LIST_PHOTOS));
  };
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [budget, setBudget] = useState('');
  // Items added on the Prices screen: onto the typed list (or the detailed rows, if that's the one in use).
  useEffect(() => {
    const apply = () => {
      const lines = listDraft.take();
      if (lines.length === 0) return;
      if (mode === 'detailed') {
        setRows((cur) => [...cur.filter((r) => r.item.trim()), ...lines.map((l) => ({ item: l.item, price: l.price ? String(l.price) : '', qty: '', note: '' }))]);
      } else {
        setMode('freetext');
        setText((cur) => [cur.trim(), ...lines.map((l) => (l.price ? `${l.item} ${l.price}` : l.item))].filter(Boolean).join('\n'));
      }
    };
    apply();
    return listDraft.subscribe(apply);
  }, [mode]);
  const [pickedMarket, setMarket] = useState<Market | null>(null);
  // "Order again": which order this list was copied from, and its market (picked once the market list has loaded).
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);
  const [copiedMarketId, setCopiedMarketId] = useState<string | null>(null);
  const market = pickedMarket ?? (copiedMarketId ? (markets.find((m) => m.id === copiedMarketId) ?? null) : null);
  const [query, setQuery] = useState('');
  const savedAddress: AddressValue | null = user?.default_delivery_address ? { address: user.default_delivery_address, landmark: user.default_delivery_landmark ?? '', latitude: user.default_delivery_latitude ?? null, longitude: user.default_delivery_longitude ?? null } : null;
  const [place_, setPlace] = useState<AddressValue>(savedAddress ?? EMPTY_ADDRESS);
  const address = place_.address;
  // The delivery fee for this address's distance, once checked (otherwise the flat fee applies).
  const [quote, setQuote] = useState<{ fee: number; km: number | null } | null>(null);
  const [checking, setChecking] = useState(false);
  // Who meets the rider: the customer, or someone they're buying for ("you pay, Mum receives"), who gets the code by text.
  const [receiver, setReceiver] = useState<'me' | 'someone'>('me');
  const [receiverName, setReceiverName] = useState('');
  const [receiverPhone, setReceiverPhone] = useState(''); // as PhoneField shows it: "803 123 4567"
  const forSomeone = receiver === 'someone';
  const [placing, setPlacing] = useState(false);
  const [problem, setProblem] = useState('');

  // Free-text: one item per line, read the way the web does ("3 packs of milk 2000").
  const parsedLines = useMemo(
    () =>
      text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map(parseListLine),
    [text],
  );
  const entries: Row[] =
    mode === 'freetext'
      ? parsedLines.map((p) => ({ item: p.description, price: p.price != null ? String(p.price) : '', qty: p.quantity != null ? String(p.quantity) : '', note: '' }))
      : mode === 'voice'
        ? note
          ? [{ item: VOICE_ITEM, price: '', qty: '', note: '' }]
          : []
        : mode === 'photo'
          ? listPhotos.length > 0
            ? [{ item: PHOTO_ITEM, price: '', qty: '', note: '' }]
            : []
          : rows;
  const spoken = mode === 'voice' && !!note;
  const photographed = mode === 'photo' && listPhotos.length > 0;
  // A spoken or photographed list is one budget item that the agent writes up: it needs a rough total.
  const asOne = spoken || photographed;
  const filled = entries.filter((r) => r.item.trim());
  const priced = filled.filter((r) => Number(r.price) > 0);
  const unpriced = filled.filter((r) => !(Number(r.price) > 0));
  const budgetTotal = unpriced.length > 0 ? Number(budget) || 0 : 0;
  const goodsTotal = priced.reduce((s, r) => s + Number(r.price), 0) + budgetTotal;

  const deliveryFee = quote ? quote.fee : pricing.deliveryFee;
  const serviceFee = goodsTotal * pricing.serviceFeeRate;
  // The most stamp duty the stall payments could attract: one charge per full threshold of goods (backend fees.emtl_allowance).
  const stampDuty = pricing.emtlThreshold > 0 ? Math.floor(goodsTotal / pricing.emtlThreshold) * pricing.emtlPerTransfer : 0;
  // Paid in full before shopping: goods, service fee, delivery and that allowance. Whatever isn't spent goes back to the wallet.
  const upfront = goodsTotal + serviceFee + deliveryFee + stampDuty;

  const shownMarkets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return markets.filter((m) => !q || [m.name, m.city, m.state].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [query, markets]);

  const setRow = (i: number, patch: Partial<Row>) => setRows((cur) => cur.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  // Opened with ?again=<order id> (the "Order again" button): fill the list, market and address from that order.
  useEffect(() => {
    if (!again) return;
    const tap = `${again}:${at ?? ''}`;
    if (tap === copiedTap.current) return;
    copiedTap.current = tap;
    let alive = true;
    api
      .getOrder(again)
      .then((o) => {
        if (!alive) return;
        const copied = rowsFrom(o);
        setCopiedFrom(o.id);
        setStep('list');
        setProblem('');
        setNote(null);
        setText('');
        setMode('detailed');
        setRows(copied.length ? copied : [blank()]);
        // Last time's estimate, less what the priced items already cover, is the budget for the rest.
        const pricedSum = copied.reduce((sum, r) => sum + (Number(r.price) || 0), 0);
        const rest = Math.round(Number(o.goods_estimate || 0) - pricedSum);
        setBudget(copied.some((r) => !(Number(r.price) > 0)) && rest > 0 ? String(rest) : '');
        setMarket(null);
        setCopiedMarketId(o.market_id);
        // Sent to someone last time: send it to them again.
        setReceiver(o.recipient_name ? 'someone' : 'me');
        setReceiverName(o.recipient_name ?? '');
        setReceiverPhone(o.recipient_phone ? formatNgPhone(o.recipient_phone) : '');
        if (o.delivery_address) {
          setPlace({ address: o.delivery_address, landmark: o.delivery_landmark ?? '', latitude: o.dropoff_latitude ?? null, longitude: o.dropoff_longitude ?? null });
          setQuote(null);
        }
      })
      .catch(() => alive && setProblem("Couldn't copy that order. Try again, or start a new list."));
    return () => {
      alive = false;
    };
  }, [again, at]);

  // Back to an empty order (after placing one, or "Start fresh" on a copied list).
  const startFresh = () => {
    setStep('list');
    setMode('freetext');
    setText('');
    setRows([blank()]);
    setNote(null);
    setListPhotos([]);
    setBudget('');
    setMarket(null);
    setCopiedMarketId(null);
    setCopiedFrom(null);
    setReceiver('me');
    setReceiverName('');
    setReceiverPhone('');
  };

  // Sends the order to the server, which checks the market is open and works out what's paid upfront. That is paid on the order page.
  const place = async (signedInJustNow = false, nameOk = false) => {
    if (!market) return setStep('market');
    if (filled.length === 0) return setStep('list');
    if (address.trim().length < MIN_ADDRESS) return setStep('address');
    // Guests build their whole order first; a phone number is only asked for here, at the last step, and then the order carries on.
    if (guest && !signedInJustNow) return askToSignIn('We need your number so your agent and rider can reach you.', () => void place(true));
    // The agent and rider see the customer's name on the order and in the chat, so a signed-in customer must have one.
    if (!guest && !user?.full_name && !nameOk) {
      await notice('Add your name first', 'Your agent and rider see it on your order and in your chat.');
      setAskingName(true);
      return;
    }
    if (asOne && !(Number(budget) > 0)) return setStep('list');
    setPlacing(true);
    setProblem('');
    try {
      // The voice note goes up first; the order only carries its link.
      const voice = spoken && note ? { voice_note_url: await api.uploadAudio(note.uri), voice_note_seconds: note.seconds } : {};
      // So do the list photos, one page at a time.
      const photos: { list_photos?: string[] } = {};
      if (photographed) {
        const urls: string[] = [];
        for (const uri of listPhotos) urls.push(await api.uploadImage(uri));
        photos.list_photos = urls;
      }
      const placed = await api.createOrder({
        ...voice,
        ...photos,
        market_id: market.id,
        delivery_address: address.trim(),
        ...(place_.landmark.trim() ? { delivery_landmark: place_.landmark.trim() } : {}),
        ...(place_.latitude != null && place_.longitude != null ? { dropoff_latitude: place_.latitude, dropoff_longitude: place_.longitude } : {}),
        ...(forSomeone ? { recipient_name: receiverName.trim(), recipient_phone: `+234${receiverPhone.replace(/\D/g, '')}` } : {}),
        // The budget for items with no price of their own; priced items carry theirs.
        listed_items_total: budgetTotal.toFixed(2),
        items: filled.map((r) => ({
          description: r.item.trim(),
          ...(Number(r.price) > 0 ? { listed_price: Number(r.price).toFixed(2) } : {}),
          ...(Number(r.qty) >= 1 ? { quantity: Number(r.qty) } : {}),
          ...(r.note.trim() ? { requested_note: r.note.trim() } : {}),
        })),
      });
      orderStore.upsert(placed);
      // Start the next order from a clean slate, then open this one.
      startFresh();
      router.push(`/customer/orders/${placed.id}`);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setPlacing(false);
    }
  };

  const SUB: Record<FlowStepKey, string> = {
    list: "Write it the way you'd tell someone: the item, and roughly what you expect to pay.",
    market: 'Where should your agent shop your list?',
    address: `We'll deliver your haul from ${market?.name || 'the market'} to your door.`,
    quote: `Not a fixed catalogue total: your agent bargains real prices at ${market?.name || 'the market'}.`,
  };
  const copy = COPY[step];
  const goTo = (to: FlowStepKey) => {
    setProblem('');
    setStep(to);
  };
  const back = () => goTo(step === 'quote' ? 'address' : step === 'address' ? 'market' : 'list');

  const Top = (
    <Animated.View entering={FadeInUp.duration(450)} className="flex-row items-center justify-between">
      {step !== 'list' ? (
        <Pressable onPress={back} hitSlop={10} accessibilityLabel="Back" className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
          <Text className="text-2xl text-ink">‹</Text>
        </Pressable>
      ) : (
        <View className="h-11 w-11" />
      )}
      <FlowSteps current={step} onStepClick={goTo} />
      <View className="h-11 w-11" />
    </Animated.View>
  );

  const Hero = (
    <View key={step} className="items-center gap-2">
      <Animated.View entering={FadeInDown.duration(500)}>
        <Float>
          <Image source={copy.art} resizeMode="contain" style={{ width: 190, height: 140 }} />
        </Float>
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(100).duration(500)} className="items-center gap-2">
        <Text className="text-center text-[30px] font-extrabold leading-[36px] tracking-tight text-ink">
          {copy.top}
          {'\n'}
          <Text className="text-[30px] font-extrabold leading-[36px] tracking-tight text-brand-orange-dark">{copy.accent}</Text>
        </Text>
        <Text className="max-w-[300px] text-center text-base leading-6 text-muted">{SUB[step]}</Text>
        {market && step !== 'market' ? (
          <Pressable onPress={() => setStep('market')} className="mt-1 rounded-full border border-line-strong bg-surface px-3.5 py-1.5">
            <Text className="text-xs font-bold text-ink">
              Shopping at {market.name} <Text className="font-semibold text-brand-orange-dark">· change</Text>
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );

  const CompactHero = (
    <View key={step} className="gap-3">
      <PageHeader top={copy.top} accent={copy.accent} subtitle={SUB[step]} art={copy.art} />
      {market && step !== 'market' ? (
        <Pressable onPress={() => setStep('market')} className="self-start rounded-full border border-line-strong bg-surface px-3.5 py-1.5">
          <Text className="text-xs font-bold text-ink">
            Shopping at {market.name} <Text className="font-semibold text-brand-orange-dark">· change</Text>
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={[]}>
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-32 pt-3" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {Top}
        {step === 'list' ? Hero : CompactHero}

        {step === 'list' ? (
          <>
            {copiedFrom ? (
              <View className="flex-row items-center gap-3 rounded-2xl bg-brand-green/15 px-4 py-3">
                <Text className="flex-1 text-sm font-semibold text-brand-army">
                  Copied from order #{shortId(copiedFrom)}. Change anything you like, then carry on.
                </Text>
                <Pressable onPress={startFresh} hitSlop={8} accessibilityRole="button">
                  <Text className="text-sm font-bold text-brand-orange-dark">Start fresh</Text>
                </Pressable>
              </View>
            ) : null}
            <Pressable
              onPress={() => router.push(market ? `/customer/prices?market=${market.id}` : '/customer/prices')}
              accessibilityRole="button"
              className="flex-row items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 active:bg-sunken">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-brand-green/15">
                <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#4F5B2E" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  {TAG.map((d) => (
                    <Path key={d} d={d} />
                  ))}
                </Svg>
              </View>
              <View className="flex-1">
                <Text className="text-sm font-bold text-ink">Not sure what things cost?</Text>
                <Text className="text-xs text-muted">See market prices and add items from there</Text>
              </View>
              <Text className="text-lg font-bold text-brand-orange-dark">›</Text>
            </Pressable>
            <SegmentedToggle
              value={mode}
              onChange={setMode}
              segments={[
                { id: 'freetext', label: 'Type it', icon: PENCIL, count: parsedLines.length },
                { id: 'voice', label: 'Say it', icon: MIC },
                { id: 'photo', label: 'Photo', icon: CAMERA, count: listPhotos.length },
                { id: 'detailed', label: 'Detailed', icon: LIST, count: rows.filter((r) => r.item.trim()).length },
              ]}
            />

            {mode === 'freetext' ? (
              <>
                <Card>
                  <Text className="text-sm text-muted">
                    Type or paste one item per line, like <Text className="font-semibold text-ink">&quot;3 packs of milk 2000&quot;</Text>. We pick up the price and quantity for you.
                  </Text>
                  <Field
                    multiline
                    value={text}
                    onChangeText={setText}
                    placeholder={'3 packs of milk 2000\nPepper 1500\nOnions\nTomatoes ₦800'}
                    textAlignVertical="top"
                    autoCapitalize="sentences"
                    className="min-h-[180px]"
                  />
                </Card>
                {parsedLines.length > 0 ? (
                  <Card>
                    <Text className="text-xs font-bold uppercase tracking-wide text-faint">We read it as</Text>
                    {parsedLines.map((p, i) => (
                      <View key={i} className="flex-row items-center gap-3 py-1">
                        <ItemArt name={p.description} />
                        <Text className="flex-1 text-sm font-semibold text-ink" numberOfLines={1}>
                          {p.description}
                          {p.quantity != null ? <Text className="text-xs text-faint"> ×{p.quantity}</Text> : null}
                        </Text>
                        <Text className={p.price != null ? 'text-sm font-bold text-brand-army' : 'text-xs font-semibold text-faint'}>{p.price != null ? naira(p.price) : 'no price'}</Text>
                      </View>
                    ))}
                  </Card>
                ) : null}
              </>
            ) : mode === 'voice' ? (
              <Card>
                <Text className="text-sm text-muted">
                  Say your list the way you&apos;d tell someone going to the market for you:{' '}
                  <Text className="font-semibold text-ink">&quot;Two paint of garri, tomatoes for 2,000, small pepper…&quot;</Text> Your agent listens to it while shopping.
                </Text>
                {!note ? <Image source={require('../../../../../assets/illustrations/voice-note-list.webp')} resizeMode="contain" className="h-36 w-full" /> : null}
                <VoiceNoteRecorder value={note} onChange={setNote} />
              </Card>
            ) : mode === 'photo' ? (
              <Card>
                <Text className="text-sm text-muted">
                  Got your list on paper? Take a clear photo of it. <Text className="font-semibold text-ink">Your agent reads it and writes it up before shopping.</Text>
                </Text>
                {listPhotos.length === 0 ? <Image source={require('../../../../../assets/illustrations/list-photo.webp')} resizeMode="contain" className="h-36 w-full" /> : null}
                {listPhotos.length > 0 ? (
                  <View className="flex-row flex-wrap gap-3 pt-1">
                    {listPhotos.map((uri, i) => (
                      <View key={uri}>
                        <Image source={{ uri }} className="h-28 w-24 rounded-xl bg-sunken" accessibilityLabel={`List photo ${i + 1}`} />
                        <Pressable
                          onPress={() => setListPhotos((cur) => cur.filter((u) => u !== uri))}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove photo ${i + 1}`}
                          className="absolute -right-2 -top-2 h-7 w-7 items-center justify-center rounded-full border border-line-strong bg-surface">
                          <Text className="text-xs font-extrabold text-red-700">✕</Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
                {listPhotos.length < MAX_LIST_PHOTOS ? (
                  <View className="gap-2">
                    <Button label={pickingPhoto === 'camera' ? 'Opening camera…' : listPhotos.length ? 'Take another page' : 'Take a photo of your list'} disabled={!!pickingPhoto} onPress={() => void addListPhoto('camera')} />
                    <Button label={pickingPhoto === 'library' ? 'Opening your photos…' : 'Choose from your photos'} variant="outline" disabled={!!pickingPhoto} onPress={() => void addListPhoto('library')} />
                  </View>
                ) : (
                  <Text className="text-center text-xs text-faint">That&apos;s the most pages for one order.</Text>
                )}
                <Text className="text-xs leading-4 text-faint">Write clearly, one item per line, and add a price if you know it. Lay the paper flat in good light.</Text>
              </Card>
            ) : (
              <>
                {rows.map((r, i) => (

              <Card key={i}>
                <View className="flex-row items-center gap-2">
                  <Field className="flex-1" placeholder="e.g. 500 naira pepper" value={r.item} onChangeText={(t) => setRow(i, { item: t })} />
                  {rows.length > 1 ? (
                    <Pressable onPress={() => setRows((cur) => cur.filter((_, k) => k !== i))} hitSlop={8} className="h-10 w-10 items-center justify-center rounded-full bg-sunken">
                      <Text className="text-lg text-muted">×</Text>
                    </Pressable>
                  ) : null}
                </View>
                <View className="flex-row gap-2">
                  <Field className="flex-1" placeholder="Price ₦ (optional)" value={r.price} onChangeText={(t) => setRow(i, { price: t })} keyboardType="decimal-pad" />
                  <Field className="w-24" placeholder="Qty" value={r.qty} onChangeText={(t) => setRow(i, { qty: t.replace(/\D/g, '') })} keyboardType="number-pad" />
                </View>
                <Field placeholder="Note: stall, ripeness, brand (optional)" value={r.note} onChangeText={(t) => setRow(i, { note: t })} />
              </Card>
            ))}
            <Button
                  label="Add another item"
                  variant="outline"
                  onPress={() => setRows((cur) => [...cur, blank()])}
                  icon={
                    <View className="h-7 w-7 items-center justify-center rounded-full bg-brand-orange">
                      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#1A1A1A" strokeWidth={2.75} strokeLinecap="round">
                        <Path d="M12 5v14M5 12h14" />
                      </Svg>
                    </View>
                  }
                />
              </>
            )}

            {unpriced.length > 0 ? (
              <Card>
                <SectionHeader
                  title={asOne ? 'About how much will it all cost?' : 'Budget for unpriced items'}
                  subtitle={asOne ? 'A rough total is fine. Your agent tells you the real prices before buying.' : `${unpriced.length} item${unpriced.length === 1 ? ' has' : 's have'} no price. About how much should they cost in total?`}
                />
                <Field placeholder="Total budget ₦" value={budget} onChangeText={setBudget} keyboardType="decimal-pad" />
              </Card>
            ) : null}

            <Card>
              <View className="flex-row items-center justify-between">
                <Text className="text-muted">{spoken ? 'Your estimate · voice note' : photographed ? `Your estimate · list photo${listPhotos.length === 1 ? '' : 's'}` : `Your estimate · ${filled.length} item${filled.length === 1 ? '' : 's'}`}</Text>
                <Text className="text-xl font-extrabold text-ink">{naira(goodsTotal)}</Text>
              </View>
              {problem ? <Text className="text-center text-sm font-semibold text-red-700">{problem}</Text> : null}
              <Button
                label="Continue"
                onPress={() => {
                  if (mode === 'voice' && !note) return setProblem('Record your list first.');
                  if (mode === 'photo' && listPhotos.length === 0) return setProblem('Take a photo of your list first.');
                  if (filled.length === 0) return setProblem('Add at least one item to your list first.');
                  if (asOne && !(Number(budget) > 0)) return setProblem('Add a rough total, so we can work out what to pay.');
                  setProblem('');
                  setStep(market ? 'address' : 'market');
                }}
              />
            </Card>
          </>
        ) : null}

        {step === 'market' ? (
          <>
            <Field placeholder="Search markets" value={query} onChangeText={setQuery} autoCapitalize="none" />
            {marketsLoading ? <Text className="text-center text-muted">Loading markets…</Text> : null}
            {marketsError ? (
              <View className="items-center gap-2 rounded-3xl border border-line bg-surface p-5">
                <Text className="text-center text-sm font-semibold text-red-700">{marketsError}</Text>
                <Button label="Try again" variant="outline" onPress={retryMarkets} />
              </View>
            ) : null}
            {!marketsLoading && !marketsError && shownMarkets.length === 0 ? <Text className="text-muted">No markets match your search.</Text> : null}
            {shownMarkets.map((m, i) => {
              const selected = market?.id === m.id;
              const tile = MARKET_TILES[i % MARKET_TILES.length];
              const open = marketOpenNow(m);
              return (
                <Animated.View key={m.id} entering={FadeInDown.delay(i * 90).duration(450)}>
                  <Pressable
                    disabled={!open}
                    onPress={() => {
                      setMarket(m);
                      setStep('address');
                    }}
                    className={'flex-row items-center gap-4 overflow-hidden rounded-3xl bg-surface p-4 ios:shadow-sm active:bg-surface-2 ' + (selected ? 'border-2 border-brand-orange' : 'border border-line') + (open ? '' : ' opacity-60')}
                    style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
                    <View className={`h-[84px] w-[84px] items-center justify-center rounded-2xl ${tile.tint}`}>
                      <Image source={tile.art} resizeMode="contain" className="h-[68px] w-[68px]" />
                    </View>
                    <View className="flex-1 gap-1">
                      <Text className="text-lg font-extrabold tracking-tight text-ink">{m.name}</Text>
                      <Text className="text-sm font-semibold text-brand-orange-dark">{[m.city, m.state].filter(Boolean).join(', ')}</Text>
                      <Text className={'text-xs font-bold ' + (open ? 'text-brand-army' : 'text-red-700')}>{open ? `Open until ${clock(m.closing_time)}` : `Closed · opens ${clock(m.opening_time)}`}</Text>
                      {m.description ? <Text className="text-sm leading-5 text-muted" numberOfLines={2}>{m.description}</Text> : null}
                    </View>
                    <Text className="text-2xl text-brand-orange-dark">›</Text>
                  </Pressable>
                </Animated.View>
              );
            })}
          </>
        ) : null}

        {step === 'address' ? (
          <>
            <Card>
              <Text className="text-base font-bold text-ink">Who&apos;s receiving it?</Text>
              <SegmentedToggle
                value={receiver}
                onChange={setReceiver}
                segments={[
                  { id: 'me', label: 'Me', icon: PERSON },
                  { id: 'someone', label: 'Someone else', icon: GIFT },
                ]}
              />
              {forSomeone ? (
                <>
                  <Text className="text-sm text-muted">You pay and can follow the order. We&apos;ll text them the code to give the rider, so they don&apos;t need the app.</Text>
                  <Field placeholder="Their name, like Mum or Mama Ngozi" value={receiverName} onChangeText={setReceiverName} autoCapitalize="words" maxLength={80} />
                  <PhoneField value={receiverPhone} onChange={setReceiverPhone} />
                </>
              ) : null}
            </Card>
            <AddressPicker value={place_} onChange={setPlace} saved={forSomeone ? null : savedAddress} near={market?.latitude != null && market?.longitude != null ? { latitude: market.latitude, longitude: market.longitude } : null} />
            {problem ? <Text className="text-sm font-semibold text-red-700">{problem}</Text> : null}
            <Button
              label="Continue"
              busy={checking}
              onPress={async () => {
                if (forSomeone && receiverName.trim().length < 2) return setProblem("Add the name of the person receiving it.");
                if (forSomeone && receiverPhone.replace(/\D/g, '').length !== 10) return setProblem('Add their phone number, so we can text them the code.');
                if (address.trim().length < MIN_ADDRESS) return setProblem(forSomeone ? 'Enter their street and area, so the rider can find them.' : 'Enter the street and area, so your rider can find you.');
                setProblem('');
                setQuote(null);
                if (market && place_.latitude != null && place_.longitude != null) {
                  setChecking(true);
                  try {
                    const q = await api.deliveryQuote(market.id, place_.latitude, place_.longitude);
                    if (!q.deliverable) return setProblem(q.reason ?? "We can't deliver to that address.");
                    setQuote({ fee: Number(q.delivery_fee), km: q.distance_km });
                  } catch {
                    // Couldn't check: carry on with the flat fee. The server prices and checks the order itself.
                  } finally {
                    setChecking(false);
                  }
                }
                setStep('quote');
              }}
            />
          </>
        ) : null}

        {step === 'quote' && market ? (
          <>
            <Card>
              <SectionHeader title="Your list" subtitle={spoken ? 'Your agent listens to this while shopping.' : photographed ? 'Your agent reads this and writes it up before shopping.' : 'What your agent will shop for.'} />
              {spoken && note ? <VoiceNotePlayer source={note.uri} seconds={note.seconds} label="Your voice note" /> : null}
              {photographed ? (
                <View className="flex-row flex-wrap gap-3">
                  {listPhotos.map((uri, i) => (
                    <Image key={uri} source={{ uri }} className="h-28 w-24 rounded-xl bg-sunken" accessibilityLabel={`List photo ${i + 1}`} />
                  ))}
                </View>
              ) : null}
              {asOne ? null : filled.map((r, i) => (
                <View key={i} className="flex-row items-center gap-3 border-t border-dashed border-line-strong py-2.5">
                  <ItemArt name={r.item} />
                  <Text className="flex-1 text-sm font-semibold text-ink" numberOfLines={1}>
                    {r.item.trim()}
                    {Number(r.qty) >= 1 ? <Text className="text-xs text-faint"> ×{r.qty}</Text> : null}
                  </Text>
                  <Text className={Number(r.price) > 0 ? 'text-sm font-bold text-ink' : 'text-xs font-semibold text-faint'}>{Number(r.price) > 0 ? naira(r.price) : 'from budget'}</Text>
                </View>
              ))}
            </Card>
            <Card>
              <View className="items-center py-2">
                <Text className="text-sm font-semibold text-muted">Estimated total</Text>
                <Text className="text-[40px] font-extrabold leading-[46px] tracking-tight text-ink">{naira(upfront)}</Text>
                <Text className="text-xs text-faint">goods, delivery and fees</Text>
              </View>
              <View className="my-1 h-px bg-line-strong" />
              <View className="flex-row justify-between"><Text className="text-muted">Goods estimate</Text><Text className="font-semibold text-ink">{naira(goodsTotal)}</Text></View>
              <View className="flex-row justify-between"><Text className="text-muted">Delivery quote</Text><Text className="font-semibold text-ink">{naira(deliveryFee)}</Text></View>
              {forSomeone ? <Text className="text-xs text-faint">Delivering to {receiverName.trim()} (+234 {receiverPhone}). We&apos;ll text them the code.</Text> : null}
              {quote?.km != null ? <Text className="text-xs text-faint">About {quote.km} km from {market?.name}. Further addresses cost a little more.</Text> : null}
              <View className="flex-row justify-between"><Text className="text-muted">{`Service fee (${+(pricing.serviceFeeRate * 100).toFixed(1)}%)`}</Text><Text className="font-semibold text-ink">{naira(serviceFee)}</Text></View>
              {stampDuty > 0 ? <View className="flex-row justify-between"><Text className="text-muted">Bank stamp duty, at most</Text><Text className="font-semibold text-ink">{naira(stampDuty)}</Text></View> : null}
              {upfront > 0 ? (
                <View className="rounded-2xl bg-brand-orange/[0.12] px-3 py-3">
                  <Text className="text-sm text-ink/80">
                    {`You pay ${naira(upfront)} before shopping starts. Your agent pays the stalls from it, and whatever isn't spent goes back to your wallet.`}
                  </Text>
                </View>
              ) : null}
              <Text className="text-xs text-faint">Delivering to: {address}</Text>
              {problem ? <Text className="text-center text-sm font-semibold text-red-700">{problem}</Text> : null}
              <Button label="Place my order" busy={placing} onPress={() => void place()} />
            </Card>
          </>
        ) : null}
      </ScrollView>
      {/* Asked for at the moment it matters: placing the first order. Saving carries straight on with the order. */}
      <EditProfileSheet visible={askingName} onClose={() => setAskingName(false)} onSaved={() => void place(false, true)} />
    </SafeAreaView>
  );
}
