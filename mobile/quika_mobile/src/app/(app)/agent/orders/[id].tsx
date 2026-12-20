import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Image } from '@/components/Image';
import BankPicker from '@/components/BankPicker';
import { Text } from '@/components/Text';

import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import GoodsPhotos from '@/components/GoodsPhotos';
import MarketMap from '@/components/agent/MarketMap';
import { look } from '@/components/customer/orderLook';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import OrderIdChip from '@/components/OrderIdChip';
import { Button, Card, Field, Float, ItemArt, ListCard, SafeAreaView, StatusBadge } from '@/components/ui';
import SegmentedToggle from '@/components/SegmentedToggle';
import VoiceListCard from '@/components/VoiceListCard';

import { calls } from '@/lib/calls';
import { errMsg, naira } from '@/lib/format';
import { NOT_HERE_REASONS, timeLeft, useNow } from '@/lib/notHere';
import { api, type AgentStall, type Hub, type StallMatch } from '@/lib/api';
import { useMarkets } from '@/lib/catalog';
import { agentOrderStore, useAgentOrder, useAgentOrderState, useAgentOrderSync } from '@/lib/orderStore';
import { photoLocation, type Place, type ProofPhoto } from '@/lib/proof';
import type { AgentOrder, OrderItem, Purchase } from '@/lib/types';
import { VENDOR_PAGE } from '@/lib/site';
import { useDaylightWhileMounted } from '@/lib/theme';
import { useJobLocation } from '@/lib/jobLocation';

const LIST_ICON = ['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01'];
const MAP_ICON = [
  'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z',
  'M15 5.764v15',
  'M9 3.236v15',
];

// The agent's shopping screen, live from the server (mirrors the web's shared Shopping screen).

const HEADLINE: Record<string, string> = {
  agent_assigned: 'Ready to shop',
  paid: 'Take it to the hub',
  dropped_at_hub: 'Dropped: waiting for check-in',
  received_by_hub: 'At the hub: a rider is next',
  ready_for_pickup: 'At the hub: a rider is next',
  packed: 'Packed: awaiting pickup',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  closed: 'Delivered',
  cancelled_unpaid: 'Not paid',
};
const BODY: Record<string, string> = {
  agent_assigned: "Start shopping when you're ready: bargain live, buy, and keep proof of purchase.",
  shopping: 'Tick items as you buy them and pay each stall directly below.',
  paid: 'Carry everything to the hub in the market and drop it with the shopkeeper.',
  dropped_at_hub: 'The shopkeeper will check it in against the list.',
  received_by_hub: "You're done here. The hub hands it to a rider.",
  ready_for_pickup: "You're done here. The hub hands it to a rider.",
  cancelled_unpaid: "The difference wasn't paid in time. Return any goods you already bought.",
};
const AT_HUB_NOTE: Record<string, string> = {
  dropped_at_hub: 'Dropped at the hub. Waiting for the shopkeeper to check it in.',
  received_by_hub: 'The hub has checked your drop-off in.',
  ready_for_pickup: 'Ready at the hub. Waiting for a rider.',
  out_for_delivery: 'A rider has collected it and is on the way.',
  delivered: 'Delivered.',
  closed: 'Delivered.',
};

/** Taking the paid order to the hub: pick the hub, photograph the goods, and drop. The hub's shopkeeper checks it in from there. */
function DropAtHub({ order, place }: { order: AgentOrder; place?: Place }) {
  const [hubs, setHubs] = useState<Hub[] | null>(null);
  const [hubId, setHubId] = useState<string | null>(null);
  const [photos, setPhotos] = useState<ProofPhoto[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let alive = true;
    api.getHubs(order.market_id)
      .then((h) => alive && setHubs(h.filter((x) => x.is_active)))
      .catch((e: Error) => {
        if (!alive) return;
        setHubs([]);
        setProblem(e.message);
      });
    return () => {
      alive = false;
    };
  }, [order.market_id]);

  const drop = async () => {
    if (photos.length === 0) return setTried(true);
    if (hubs && hubs.length > 1 && !hubId) return setProblem('Choose the hub you are dropping at.');
    setBusy(true);
    setProblem('');
    try {
      const refs = await Promise.all(photos.map((p) => api.uploadImage(p.uri)));
      await api.dropAtHub(order.id, hubId ?? undefined);
      // The drop has happened; if the photos fail to attach, the shopkeeper still checks the goods in.
      await api.addPackingPhotos(order.id, refs).catch(() => undefined);
      await agentOrderStore.load(order.id);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card accent>
      <Image source={require('../../../../../assets/illustrations/hub-dropoff.webp')} resizeMode="contain" className="h-32 w-full" />
      <Text className="text-lg font-bold text-ink">Take it to the hub</Text>
      <Text className="mb-2 text-sm text-muted">
        Paid. Carry everything to the hub in the market and drop it with the shopkeeper. They check it in and hand it to a rider.
      </Text>
      {hubs === null ? (
        <Text className="rounded-2xl bg-sunken px-4 py-3 text-sm text-muted">Finding the hub…</Text>
      ) : hubs.length === 0 ? (
        <Text className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">This market has no hub set up yet. Please tell Qyka.</Text>
      ) : hubs.length === 1 ? (
        <Text className="rounded-2xl bg-sunken px-4 py-3 text-sm font-semibold text-ink">Drop at: {hubs[0].name}</Text>
      ) : (
        <View className="gap-1.5">
          <Text className="ml-1 text-xs font-bold uppercase tracking-wide text-faint">Which hub?</Text>
          <View className="flex-row flex-wrap gap-2">
            {hubs.map((h) => (
              <Pressable
                key={h.id}
                onPress={() => setHubId(h.id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: hubId === h.id }}
                className={'rounded-full border px-3.5 py-2 ' + (hubId === h.id ? 'border-brand-orange bg-brand-orange' : 'border-line-strong bg-surface')}>
                <Text className={'text-sm font-bold ' + (hubId === h.id ? 'text-ink' : 'text-muted')}>{h.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <Text className="ml-1 mt-2 text-xs font-bold uppercase tracking-wide text-faint">Photo of the goods (required)</Text>
      <GoodsPhotos
        photos={photos}
        onChange={setPhotos}
        place={place}
        error={tried && photos.length === 0 ? 'Add a photo of the goods to continue.' : undefined}
        hint="Photograph everything you're handing over, together. It is your proof it was all there."
      />
      {problem ? <Text className="text-sm font-semibold text-red-700">{problem}</Text> : null}
      <Button label="I've dropped it at the hub" busy={busy} disabled={hubs !== null && hubs.length === 0} onPress={drop} />
    </Card>
  );
}

function ItemRow({
  item,
  actionable,
  selected,
  onToggle,
  stallName,
  receiptUri,
  onPreview,
  onUnavailable,
  onFound,
  busy,
  now,
}: {
  item: OrderItem;
  actionable: boolean;
  selected: boolean;
  onToggle: () => void;
  stallName: string | null;
  /** The photo the agent attached when paying for this item. */
  receiptUri?: string | null;
  onPreview: (uri: string) => void;
  /** Tells the customer it isn't here, with an optional reason. */
  onUnavailable: (note?: string) => Promise<boolean>;
  /** Takes back a "not here" the customer hasn't answered yet. */
  onFound: () => void;
  busy: boolean;
  now: number;
}) {
  const bought = item.confirmed_price != null;
  const dropped = !bought && item.availability === 'dropped';
  const waiting = !bought && item.availability === 'unavailable';
  const elsewhere = !bought && item.availability === 'buy_elsewhere';
  const overagePending = !bought && item.availability === 'overage_pending';
  const quiet = bought || dropped;
  // "Not here" opens a short question in the row itself: why (one tap), then tell the customer.
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const closeAsk = () => {
    setAsking(false);
    setReason('');
    setNote('');
  };
  const send = async () => {
    if (await onUnavailable(note.trim() || reason || undefined)) closeAsk();
  };
  const left = timeLeft(item.answer_by, now);

  return (
    <View className={'gap-2 px-4 py-3.5 ' + (quiet ? 'bg-sunken-2' : waiting ? 'bg-amber-50' : '')}>
      <View className="flex-row items-center gap-3">
        {actionable && !asking ? (
          <Pressable
            onPress={onToggle}
            hitSlop={8}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`Mark ${item.description} as bought`}
            className={'h-8 w-8 items-center justify-center rounded-full border-2 ' + (selected ? 'border-brand-orange bg-brand-orange' : 'border-line-strong bg-surface')}>
            {selected ? <Text className="font-extrabold text-ink">✓</Text> : null}
          </Pressable>
        ) : null}
        {bought ? (
          <View className="h-7 w-7 items-center justify-center rounded-full bg-brand-green/10">
            <Text className="font-extrabold text-brand-army">✓</Text>
          </View>
        ) : null}
        <ItemArt name={item.description} />
        <View className="flex-1">
          <Text className={'font-semibold ' + (quiet ? 'text-faint line-through' : 'text-ink')}>
            {item.quantity ? `${item.quantity} × ` : ''}
            {item.description}
          </Text>
          {item.requested_note && actionable ? <Text className="text-sm text-muted">{item.requested_note}</Text> : null}
          {item.listed_price != null && actionable ? <Text className="text-sm text-muted">Customer expected: {naira(item.listed_price)}</Text> : null}
          {item.preferred_stall_id && actionable && !elsewhere ? <Text className="text-sm font-semibold text-brand-orange-dark">Preferred stall: {stallName || '…'}</Text> : null}
          {elsewhere ? <Text className="text-sm font-semibold text-brand-army">Customer said: try another stall</Text> : null}
          {bought ? <Text className="font-semibold text-brand-army">Bought: {naira(item.confirmed_price!)}</Text> : null}
          {dropped ? <Text className="text-sm font-semibold text-faint">Left out. Don&apos;t buy it.</Text> : null}
          {overagePending ? <Text className="text-sm font-semibold text-amber-700">Waiting for customer to approve {naira(item.overage_requested_price ?? 0)}</Text> : null}
        </View>
        {bought && receiptUri ? (
          <Pressable onPress={() => onPreview(receiptUri)} accessibilityLabel="View photo of the goods">
            <Image source={{ uri: receiptUri }} className="h-12 w-12 rounded-xl bg-sunken" />
          </Pressable>
        ) : null}
        {actionable && !asking && !selected ? (
          <Pressable
            onPress={() => setAsking(true)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`${item.description} is not here`}
            className="rounded-full border border-line-strong bg-surface px-3 py-2 active:bg-sunken">
            <Text className="text-xs font-bold text-ink">Not here</Text>
          </Pressable>
        ) : null}
      </View>

      {asking ? (
        <View className="mt-3 gap-3 border-t border-line pt-3">
          <Text className="text-sm font-semibold text-ink">
            {elsewhere ? 'Not at the other stall either?' : item.preferred_stall_id ? `Not at ${stallName || 'the preferred stall'}?` : 'Why isn’t it here?'} Pick one, and we’ll ask the customer.
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {NOT_HERE_REASONS.map((r) => (
              <Pressable
                key={r}
                onPress={() => {
                  setReason(reason === r ? '' : r);
                  setNote('');
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: reason === r }}
                className={'rounded-full border px-3.5 py-2 ' + (reason === r ? 'border-brand-orange bg-brand-orange' : 'border-line-strong bg-surface')}>
                <Text className={'text-sm font-bold ' + (reason === r ? 'text-ink' : 'text-muted')}>{r}</Text>
              </Pressable>
            ))}
          </View>
          <Field
            placeholder="Or say what you found (optional)"
            value={note}
            onChangeText={(t) => {
              setNote(t.slice(0, 140));
              if (t) setReason('');
            }}
            className="py-3"
          />
          <View className="flex-row gap-2">
            <Button label="Cancel" variant="neutral" className="flex-1" onPress={closeAsk} />
            <Button label="Ask customer" className="flex-1" busy={busy} onPress={() => void send()} />
          </View>
        </View>
      ) : null}

      {waiting ? (
        <View className="mt-3 gap-2 rounded-2xl bg-amber-50 p-3">
          <Text className="text-sm font-semibold text-amber-800">
            Waiting for the customer{left ? ` · ${left}` : ''}
          </Text>
          <Text className="text-xs text-amber-900/80">
            {item.unavailable_note ? `You said: ${item.unavailable_note}. ` : ''}Carry on with the rest. If they don&apos;t answer, it&apos;s left out.
          </Text>
          <Button label="Found it after all" variant="outline" disabled={busy} onPress={onFound} />
        </View>
      ) : null}
    </View>
  );
}

/** Where the phone is, for registering a stall. A clear error if location is off or unavailable. */
async function stallLocation(): Promise<{ latitude: number; longitude: number; accuracy_m: number; location_mocked: boolean }> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) throw new Error('Allow location for Qyka to add a stall. It checks that you are inside the market.');
  const fix = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    new Promise<null>((r) => setTimeout(() => r(null), 15000)),
  ]).catch(() => null);
  if (!fix) throw new Error("Couldn't get your location. Turn on location (GPS), move to a more open spot and try again.");
  return {
    latitude: fix.coords.latitude,
    longitude: fix.coords.longitude,
    accuracy_m: Math.round(fix.coords.accuracy ?? 100),
    // Android says when a location-changing app is supplying it; the server refuses those and tells admins.
    location_mocked: fix.mocked === true,
  };
}

export default function AgentOrderScreen() {
  // Shopping in the market, in daylight: adaptive mode keeps the clear daytime look while this order is open.
  useDaylightWhileMounted();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  // The order comes from the server and is asked for again every few seconds, so the customer's approvals and payments show up here.
  useAgentOrderSync(id);
  const { loaded, error: loadError } = useAgentOrderState();
  const found = useAgentOrder(id);
  const { markets } = useMarkets();

  // Pay-a-stall form
  const [selected, setSelected] = useState<string[]>([]);
  // Registering a stall: the owner's payout account (the only one the stall can ever be paid to).
  const [account, setAccount] = useState('');
  const [bankCode, setBankCode] = useState('');
  // Ticks so a waiting item's "8 min left" stays current.
  const now = useNow();
  // The stall owner's name from their bank, looked up once the number and bank are both in. Saving waits for it.
  const lookupKey = account.length === 10 && bankCode ? `${account}|${bankCode}` : '';
  const [lookup, setLookup] = useState<{ key: string; name?: string; error?: string }>({ key: '' });
  useEffect(() => {
    if (!lookupKey) return;
    let alive = true;
    const t = setTimeout(() => {
      api
        .resolveVendorAccount(account, bankCode)
        .then((r) => alive && setLookup({ key: lookupKey, name: r.account_name }))
        .catch((e) => alive && setLookup({ key: lookupKey, error: errMsg(e) }));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [lookupKey, account, bankCode]);
  const owner = lookupKey && lookup.key === lookupKey ? lookup : null;
  const checkingName = !!lookupKey && !owner;
  const [prices, setPrices] = useState<Record<string, string>>({});
  // The photo of the goods is required to pay a stall; the server keeps it with the payment as the receipt.
  const [photos, setPhotos] = useState<ProofPhoto[]>([]);
  const [triedPay, setTriedPay] = useState(false);
  // True when the server refused a price above what the customer approved: the agent can ask them to approve more.
  const [needsApproval, setNeedsApproval] = useState(false);
  // The stalls in this market (with whether each can be paid yet), and registering one that isn't listed.
  const [vendors, setVendors] = useState<AgentStall[]>([]);
  const [vendorId, setVendorId] = useState<string | null>(null);
  const [addingStall, setAddingStall] = useState(false);
  const [stallName, setStallName] = useState('');
  const [stallDesc, setStallDesc] = useState('');
  const [stallPhone, setStallPhone] = useState('');
  // "Who sells it?": searching the market's stalls by their prices and by what agents bought there.
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<StallMatch[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  // The shopping list, or the market as a map (swapped in place: see components/agent/MarketMap).
  const [view, setView] = useState<'list' | 'map'>('list');
  const [edges, setEdges] = useState<{ latitude: number; longitude: number }[][]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  // A live photo of the stall (camera only), sent to the hub with the registration.
  const [stallPhotos, setStallPhotos] = useState<ProofPhoto[]>([]);
  const [triedStall, setTriedStall] = useState(false);
  const [stallNotice, setStallNotice] = useState('');
  const [purchases, setPurchases] = useState<(Purchase & { status: string })[]>([]);
  const [viewingUri, setViewingUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');

  const status = found?.status;
  // Where the agent is, about once a minute, from accepting the order until it's dropped at the hub.
  useJobLocation(!!status && ['agent_assigned', 'shopping', 'awaiting_payment', 'paid'].includes(status));
  const marketId = found?.market_id;
  // The market's shape is only fetched the first time the map is opened (it rarely changes).
  const wantsMap = view === 'map';
  useEffect(() => {
    if (!wantsMap || !marketId || edges.length) return;
    api.getMarketEdges(marketId).then(setEdges).catch(() => undefined);
  }, [wantsMap, marketId, edges.length]);
  // Only a confirmed stall with an account on record can be paid (the server refuses the rest); ones the hub hasn't
  // confirmed yet are shown as waiting, and confirmed ones with no account are named so the agent can re-register them.
  const payable = vendors.filter((v) => v.status === 'confirmed' && v.account_last4);
  const noAccount = vendors.filter((v) => v.status === 'confirmed' && !v.account_last4);
  const waiting = vendors.filter((v) => v.status === 'pending');
  const payStall = payable.find((v) => v.id === vendorId) ?? null;
  const boughtCount = found ? found.items.filter((it) => it.confirmed_price != null).length : 0;

  // Reloaded every 20 s while shopping, so a stall the hub has just confirmed becomes payable without leaving the screen.
  useEffect(() => {
    if (!marketId || status !== 'shopping') return;
    let alive = true;
    const load = () => api.getAgentStalls(marketId).then((v) => alive && setVendors(v)).catch(() => undefined);
    void load();
    const t = setInterval(load, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [marketId, status]);

  // Each stall payment, with its photo, shown on the items it covered.
  useEffect(() => {
    if (!id || !status || status === 'agent_assigned') return;
    let alive = true;
    api.getPurchases(id).then((p) => alive && setPurchases(p)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, status, boughtCount]);

  // Runs something on the server, then reloads the order. Any failure is shown near the top of the page.
  // Runs something on the server, then reloads the order. True if it worked; a failure is shown at the top.
  const act = async (fn: () => Promise<unknown>, after?: () => void): Promise<boolean> => {
    setBusy(true);
    setProblem('');
    setNotice('');
    try {
      await fn();
      await agentOrderStore.load(id);
      after?.();
      return true;
    } catch (e) {
      setProblem((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/agent'));

  if (!found) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-canvas px-8" edges={['top', 'bottom']}>
        <Text className="text-center text-base text-muted">{loaded && loadError ? loadError : loaded ? "We couldn't find that order." : 'Loading the order…'}</Text>
        <Button label="Back" variant="outline" onPress={back} />
      </SafeAreaView>
    );
  }

  const order: AgentOrder = found;
  const items = order.items;
  const market = markets.find((m) => m.id === order.market_id);
  // Photos are checked against the market, when the server knows where it is.
  const place: Place | undefined = market && market.latitude != null && market.longitude != null ? { name: market.name, latitude: market.latitude, longitude: market.longitude } : undefined;

  const isShopping = status === 'shopping';
  const stallLabel = (sid: string | null) => vendors.find((v) => v.id === sid)?.name ?? null;
  const receiptFor = (it: OrderItem) => purchases.find((p) => p.id === it.vendor_transfer_id)?.photo_ref ?? null;

  const selectedItems = items.filter((it) => selected.includes(it.id));
  const payTotal = selectedItems.reduce((sum, it) => sum + (Number(prices[it.id]) || 0), 0);
  const headline = status === 'shopping' ? `${boughtCount} of ${items.length} bought` : HEADLINE[status as string] || 'Order status';
  // Two-tone: everything but the last word in ink, the last word in peach.
  const words = headline.split(' ');
  const headTop = words.length > 1 ? words.slice(0, -1).join(' ') : headline;
  const headAccent = words.length > 1 ? words[words.length - 1] : '';

  const toggle = (itemId: string) => setSelected((cur) => (cur.includes(itemId) ? cur.filter((x) => x !== itemId) : [...cur, itemId]));

  // Pays the stall from the company's float. The server checks the customer's cap and the float, then moves the money.
  async function payVendor() {
    setProblem('');
    setNotice('');
    setNeedsApproval(false);
    if (!payStall) return setProblem('Choose the stall you bought from. Only a stall the hub has confirmed can be paid.');
    if (selectedItems.some((it) => !(Number(prices[it.id]) > 0))) return setProblem('Enter the price you paid for each item.');
    if (photos.length === 0) return setTriedPay(true);
    setBusy(true);
    try {
      const receipt = await api.uploadImage(photos[0].uri);
      await api.payVendor(order.id, {
        seller_id: payStall.id,
        items: selectedItems.map((it) => ({ item_id: it.id, price: Number(prices[it.id]).toFixed(2) })),
        photo_ref: receipt,
        // Where the photo was taken: the server checks it against the market and flags it if need be (never blocking).
        photo_location: photoLocation(photos[0]),
      });
      await agentOrderStore.load(order.id);
      setSelected([]);
      setPrices({});
      setPhotos([]);
      setTriedPay(false);
    } catch (e) {
      const m = (e as Error).message;
      setProblem(m);
      setNeedsApproval(/cap|approve/i.test(m));
    } finally {
      setBusy(false);
    }
  }

  // The price is above what the customer approved: ask them to approve it, then pay once they do.
  const askCustomer = () =>
    act(async () => {
      for (const it of selectedItems) await api.requestOverage(order.id, it.id, Number(prices[it.id]));
      setSelected([]);
      setPrices({});
      setNeedsApproval(false);
      setNotice('Asked the customer to approve. You can pay once they do.');
    });

  // Registers a stall that isn't listed, with the owner's payout account and where the phone is (the server only
  // accepts it from inside the market). It goes to the hub to confirm; it can be paid once it's confirmed.
  const closeStallForm = () => {
    setAddingStall(false);
    setStallName('');
    setStallDesc('');
    setAccount('');
    setBankCode('');
    setStallPhotos([]);
    setTriedStall(false);
    setStallPhone('');
  };
  const searchFor = async (text: string) => {
    const q = text.trim();
    setQuery(q);
    if (!q) return;
    setSearching(true);
    setSearchError('');
    try {
      setMatches(await api.searchStalls(order.market_id, q));
    } catch (e) {
      setSearchError(errMsg(e));
      setMatches(null);
    } finally {
      setSearching(false);
    }
  };
  const saveStall = () => {
    if (!owner?.name) return setProblem(owner?.error ?? "Wait for the account name to show, and check it's the stall owner.");
    if (stallPhotos.length === 0) return setTriedStall(true);
    return act(async () => {
      const here = await stallLocation();
      const photo = await api.uploadImage(stallPhotos[0].uri);
      const v = await api.createVendor(order.market_id, {
        name: stallName.trim(),
        ...(stallDesc.trim() ? { stall_description: stallDesc.trim() } : {}),
        ...here,
        account_number: account,
        bank_code: bankCode.trim(),
        photo_ref: photo,
        phone: stallPhone,
      });
      setVendors((cur) => [...cur, v]);
      setStallNotice(
        v.location_check === 'outside' || v.location_check === 'vague'
          ? `${v.name} was sent to an admin to check, because ${v.location_check === 'outside' ? "your location looked outside the market's edges" : 'your GPS was too rough'}. You can pay it once it's confirmed.`
          : `${v.name} was sent to the hub to confirm. You can pay it once it's confirmed.`,
      );
      closeStallForm();
    });
  };

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <OrderBackdrop />
      {/* Typing fields sit low on this page (the voice-list write-up, stall forms): iOS scrolls the focused field above
          the keyboard through the scroll view's insets, Android by shrinking the page. */}
      <KeyboardAvoidingView behavior="padding" enabled={Platform.OS === 'android'} className="flex-1">
      <ScrollView
        contentContainerClassName="gap-5 px-5 pb-10 pt-3"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        ref={scrollRef}
        onScroll={(e) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={32}
        showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInUp.duration(450)} className="flex-row items-center justify-between">
          <Pressable onPress={back} hitSlop={10} accessibilityLabel="Back" className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
            <Text className="text-2xl text-ink">‹</Text>
          </Pressable>
          <OrderIdChip id={order.id} />
          <View className="h-11 w-11" />
        </Animated.View>

        <Animated.View entering={FadeInDown.duration(450)} className="gap-3">
          <View className="flex-row items-center gap-3">
            <View className="flex-1 gap-1">
              <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-ink">
                {headTop}
                {headAccent ? <Text className="text-[28px] font-extrabold leading-[34px] tracking-tight text-brand-orange-dark"> {headAccent}</Text> : null}
              </Text>
              {BODY[status as string] ? <Text className="text-sm leading-5 text-muted">{BODY[status as string]}</Text> : null}
            </View>
            <Float>
              <Image source={look(order).art} resizeMode="contain" style={{ width: 92, height: 70 }} />
            </Float>
          </View>
          <View className="flex-row flex-wrap items-center gap-2">
            <StatusBadge status={order.status} />
            <View className="rounded-full border border-line-strong bg-surface px-3 py-1">
              <Text className="text-xs font-bold text-ink">
                {market?.name || 'Market'} · {items.length} item{items.length === 1 ? '' : 's'}
              </Text>
            </View>
          </View>
          {status === 'shopping' && items.length > 0 ? (
            <View className="gap-1.5">
              <View className="h-2 overflow-hidden rounded-full bg-line-strong">
                <View className="h-2 rounded-full bg-brand-orange" style={{ width: `${(boughtCount / items.length) * 100}%` }} />
              </View>
              <Text className="text-xs font-semibold text-muted">
                <Text className="font-extrabold text-ink">{boughtCount}</Text> of {items.length} bought
              </Text>
            </View>
          ) : null}
        </Animated.View>

        {problem ? (
          <View className="gap-2 rounded-2xl bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700">{problem}</Text>
            {needsApproval ? (
              <Button label="Ask the customer to approve this price" variant="outline" disabled={busy} onPress={askCustomer} />
            ) : null}
          </View>
        ) : null}
        {notice ? (
          <View className="rounded-2xl bg-brand-green/15 px-4 py-3">
            <Text className="text-sm font-semibold text-brand-army">{notice}</Text>
          </View>
        ) : null}

        {/* Chat with the customer exists only while the order is being shopped. */}
        {status === 'agent_assigned' || status === 'shopping' ? (
          <View className="flex-row gap-3">
          <Pressable
            onPress={() => router.push(`/agent/chat/${order.id}`)}
            className="flex-1 flex-row items-center gap-3 rounded-3xl border border-line bg-surface p-4 ios:shadow-sm active:bg-surface-2"
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
            <View className="h-11 w-11 items-center justify-center rounded-2xl bg-brand-orange/15">
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#D9702F" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
              </Svg>
            </View>
            <View className="flex-1">
              <Text className="text-base font-extrabold text-ink">Chat with customer</Text>
              <Text className="text-xs text-muted">Photos, price questions and substitutions</Text>
            </View>
            <Text className="text-2xl text-brand-orange-dark">›</Text>
          </Pressable>
          {/* A call rings the customer's phone in the app (neither side sees the other's number). */}
          <Pressable
            onPress={() => void calls.start(order.id, { id: '', full_name: 'Customer', avatar_url: null })}
            accessibilityRole="button"
            accessibilityLabel="Call customer"
            className="w-[76px] items-center justify-center gap-1 rounded-3xl border border-line bg-surface ios:shadow-sm active:bg-surface-2"
            style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.96 : 1 }] })}>
            <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#D9702F" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </Svg>
            <Text className="text-xs font-bold text-ink">Call</Text>
          </Pressable>
          </View>
        ) : null}

        {status === 'cancelled_unpaid' ? (
          <View className="rounded-2xl border-2 border-red-400 bg-red-50 p-4">
            <Text className="font-bold text-red-700">Not paid in time</Text>
            <Text className="mt-1 text-sm text-red-600">
              The customer didn&apos;t pay the difference within the window, so this order is cancelled. Please return any goods you already bought.
            </Text>
          </View>
        ) : null}

        {status === 'agent_assigned' ? (
          <View className="gap-2">
            <Button label="Start shopping" busy={busy} onPress={() => act(() => api.startShopping(order.id))} />
            <Button label="Release this order" variant="neutral" disabled={busy} onPress={() => act(() => api.releaseOrder(order.id), back)} />
          </View>
        ) : null}

        <VoiceListCard
          order={order}
          busy={busy}
          onSave={(list) => void act(() => api.writeUpVoiceList(order.id, list))}
          onNeedRoom={(dy) => scrollRef.current?.scrollTo({ y: scrollY.current + dy, animated: true })}
        />

        {status === 'paid' ? <DropAtHub order={order} place={place} /> : null}

        {AT_HUB_NOTE[status as string] ? (
          <View className="rounded-2xl bg-brand-green/10 px-4 py-3">
            <Text className="text-sm font-semibold text-brand-army">{AT_HUB_NOTE[status as string]}</Text>
          </View>
        ) : null}

        {isShopping ? (
          <SegmentedToggle
            value={view}
            onChange={setView}
            segments={[
              { id: 'list', label: 'List', icon: LIST_ICON },
              { id: 'map', label: 'Map', icon: MAP_ICON },
            ]}
          />
        ) : null}

        {isShopping ? (
          <Card>
            <Text className="text-sm font-bold text-ink">Who sells it?</Text>
            <Text className="text-xs leading-4 text-muted">Search this market&apos;s stalls by their prices and what agents bought there.</Text>
            <View className="flex-row items-center gap-2">
              <View className="flex-1">
                <Field placeholder="e.g. tomatoes" value={query} onChangeText={setQuery} returnKeyType="search" onSubmitEditing={() => void searchFor(query)} />
              </View>
              <Button label="Search" variant="outline" busy={searching} disabled={!query.trim()} onPress={() => void searchFor(query)} />
            </View>
            <View className="flex-row flex-wrap gap-2">
              {items
                .filter((it) => it.confirmed_price == null && it.availability !== 'dropped')
                .slice(0, 6)
                .map((it) => (
                  <Pressable key={it.id} onPress={() => void searchFor(it.description)} className="rounded-full border border-line-strong bg-surface px-3 py-1.5 active:bg-sunken">
                    <Text className="text-xs font-semibold text-muted" numberOfLines={1}>
                      {it.description}
                    </Text>
                  </Pressable>
                ))}
            </View>
            {searchError ? <Text className="text-sm font-semibold text-red-700">{searchError}</Text> : null}
            {matches && matches.length === 0 ? (
              <Text className="text-sm text-muted">No stall has &quot;{query}&quot; yet. If you find one, register it so the next agent can.</Text>
            ) : null}
            {(matches ?? []).map((r) => {
              const picked = vendorId === r.stall_id;
              const best = r.matches[0];
              const paid = r.last_paid[0];
              return (
                <Pressable
                  key={r.stall_id}
                  onPress={() => {
                    setVendorId(r.stall_id);
                    setStallNotice(`${r.name} is selected for your next payment.`);
                  }}
                  className={'gap-0.5 rounded-2xl border px-3 py-2.5 ' + (picked ? 'border-brand-orange bg-brand-orange/15' : 'border-line bg-surface')}>
                  <Text className="text-sm font-bold text-ink">
                    {r.name}
                    {picked ? ' ✓' : ''}
                  </Text>
                  {best ? (
                    <Text className="text-xs text-ink/80">
                      {best.item}
                      {best.unit ? ` (${best.unit})` : ''}: {naira(Number(best.price))}
                      {r.matches.length > 1 ? ` · +${r.matches.length - 1} more` : ''}
                    </Text>
                  ) : null}
                  {paid ? (
                    <Text className="text-xs text-muted">
                      Agents paid {naira(Number(paid.price))} for {paid.description}
                    </Text>
                  ) : null}
                  {vendors.some((v) => v.id === r.stall_id && v.latitude != null) ? (
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        setView('map');
                        setFocusId(r.stall_id);
                      }}>
                      <Text className="mt-0.5 text-xs font-bold text-brand-orange-dark">Show on map ›</Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}
          </Card>
        ) : null}

        {isShopping ? (
          addingStall ? (
            <Card>
              <Text className="text-sm font-bold text-ink">New stall at this market</Text>
              <Text className="text-xs leading-4 text-muted">{"Do this at the stall: your location is checked to make sure you're inside the market. The hub confirms the stall before it can be paid."}</Text>
              <Field placeholder="Stall name" value={stallName} onChangeText={setStallName} />
              <Field placeholder="Rough location / what they sell (optional)" value={stallDesc} onChangeText={setStallDesc} />
              <Field placeholder="Owner's phone number" value={stallPhone} onChangeText={setStallPhone} keyboardType="phone-pad" maxLength={16} />
              <Text className="-mt-1 ml-1 text-xs text-muted">They use it to sign in and keep their prices on {VENDOR_PAGE}.</Text>
              <Text className="ml-1 mt-1 text-xs font-bold uppercase tracking-wide text-faint">{"Owner's account (the stall is only ever paid here)"}</Text>
              <Field placeholder="Account number" value={account} onChangeText={(t) => setAccount(t.replace(/\D/g, '').slice(0, 10))} keyboardType="number-pad" maxLength={10} />
              <BankPicker value={bankCode} onChange={(b) => setBankCode(b.code)} placeholder="Stall owner's bank" />
              {checkingName ? <Text className="text-sm text-muted">Checking the account name…</Text> : null}
              {owner?.name ? (
                <View className="flex-row items-center gap-2 rounded-2xl bg-brand-green/20 px-3 py-2.5">
                  <Text className="text-base font-extrabold text-brand-army">✓</Text>
                  <View className="flex-1">
                    <Text className="text-sm font-extrabold text-brand-army">{owner.name}</Text>
                    <Text className="text-xs text-muted">Make sure this is the stall owner.</Text>
                  </View>
                </View>
              ) : null}
              {owner?.error ? <Text className="text-sm font-semibold text-red-700">{owner.error}</Text> : null}
              <Text className="ml-1 mt-1 text-xs font-bold uppercase tracking-wide text-faint">Photo of the stall (required)</Text>
              <GoodsPhotos
                photos={stallPhotos}
                onChange={setStallPhotos}
                max={1}
                error={triedStall && stallPhotos.length === 0 ? 'Take a photo of the stall to send it to the hub.' : undefined}
                hint="Take it now, showing the stall and its goods. The hub uses it to confirm the stall is real."
              />
              <View className="flex-row gap-2">
                <Button label="Send to hub" className="flex-1" busy={busy} disabled={!stallName.trim() || !owner?.name || stallPhone.replace(/\D/g, '').length < 10} onPress={saveStall} />
                <Button label="Cancel" variant="neutral" className="flex-1" onPress={closeStallForm} />
              </View>
            </Card>
          ) : (
            <View className="gap-2">
              {stallNotice ? (
                <View className="flex-row items-center gap-2 rounded-2xl bg-brand-green/15 px-4 py-3">
                  <Text className="text-sm font-extrabold text-brand-army">✓</Text>
                  <Text className="flex-1 text-sm font-semibold text-brand-army">{stallNotice}</Text>
                </View>
              ) : null}
              <Button label="Register a stall not listed here" variant="outline" onPress={() => { setStallNotice(''); setAddingStall(true); }} />
            </View>
          )
        ) : null}

        {isShopping && view === 'list' && selected.length === 0 && items.some((it) => it.confirmed_price == null && !['dropped', 'unavailable', 'overage_pending'].includes(it.availability)) ? (
          <View className="flex-row items-start gap-3 rounded-2xl bg-brand-orange/[0.12] px-4 py-3">
            <Text className="text-base font-extrabold text-brand-orange-dark">1</Text>
            <Text className="flex-1 text-sm leading-5 text-ink/80">
              Bought something? <Text className="font-bold text-ink">Tap the circle next to it</Text>, then enter the price and pay the stall. It&apos;s marked bought once you pay.
            </Text>
          </View>
        ) : null}

        {isShopping && view === 'map' ? (
          <MarketMap
            edges={edges}
            stalls={vendors}
            market={place}
            highlight={(matches ?? []).map((m) => m.stall_id)}
            selectedId={vendorId}
            focusId={focusId}
            onPay={(s) => {
              setVendorId(s.id);
              setStallNotice(`${s.name} is selected for your next payment. Switch to List and tick what you bought there.`);
            }}
          />
        ) : (
        <ListCard>
          {items.map((item) => {
            const bought = item.confirmed_price != null;
            const actionable = isShopping && !bought && !['dropped', 'unavailable', 'overage_pending'].includes(item.availability);
            return (
              <ItemRow
                key={item.id}
                item={item}
                actionable={actionable}
                selected={selected.includes(item.id)}
                onToggle={() => toggle(item.id)}
                stallName={stallLabel(item.preferred_stall_id)}
                receiptUri={receiptFor(item)}
                onPreview={setViewingUri}
                onUnavailable={async (note) => {
                  setSelected((cur) => cur.filter((x) => x !== item.id));
                  return act(() => api.flagUnavailable(order.id, item.id, note));
                }}
                onFound={() => void act(() => api.itemFound(order.id, item.id))}
                busy={busy}
                now={now}
              />
            );
          })}
        </ListCard>
        )}

        {isShopping && selected.length > 0 ? (
          <View className="gap-3 rounded-3xl bg-brand-orange/[0.12] p-4">
            <View className="flex-row items-center gap-3">
              <Text className="flex-1 text-lg font-bold text-ink">
                Pay for {selected.length} item{selected.length === 1 ? '' : 's'} from this stall
              </Text>
              <Image source={require('../../../../../assets/illustrations/pay-stall.webp')} resizeMode="contain" style={{ width: 84, height: 64 }} />
            </View>
            <View className="gap-1.5">
              <Text className="ml-1 text-xs font-bold uppercase tracking-wide text-faint">Which stall?</Text>
              {payable.length > 0 ? (
                <View className="flex-row flex-wrap gap-2">
                  {payable.map((v) => (
                    <Pressable
                      key={v.id}
                      onPress={() => setVendorId(vendorId === v.id ? null : v.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: vendorId === v.id }}
                      className={'rounded-full border px-3.5 py-2 ' + (vendorId === v.id ? 'border-brand-orange bg-brand-orange' : 'border-line-strong bg-surface')}>
                      <Text className={'text-sm font-bold ' + (vendorId === v.id ? 'text-ink' : 'text-muted')}>{v.name}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : noAccount.length === 0 ? (
                <Text className="text-sm text-muted">No stall here can be paid yet. Register the stall you bought from, and pay once the hub confirms it.</Text>
              ) : null}
              {waiting.length > 0 ? (
                <Text className="ml-1 text-xs text-muted">Waiting for the hub: {waiting.map((v) => v.name).join(', ')}</Text>
              ) : null}
              {noAccount.length > 0 ? (
                <Text className="ml-1 text-xs text-muted">
                  {`No account on record, so they can't be paid yet: ${noAccount.map((v) => v.name).join(', ')}. Register the stall again with the owner's account.`}
                </Text>
              ) : null}
            </View>
            {payStall ? (
              <View className="flex-row items-center gap-2 rounded-2xl bg-brand-green/20 px-3 py-2.5">
                <Text className="text-base font-extrabold text-brand-army">✓</Text>
                <View className="flex-1">
                  <Text className="text-sm font-extrabold text-brand-army">{payStall.account_name}</Text>
                  <Text className="text-xs text-muted">Paid to the account ending {payStall.account_last4}, kept with the stall.</Text>
                </View>
              </View>
            ) : null}

            <View className="gap-2 border-t border-line pt-3">
              {selectedItems.map((it) => (
                <View key={it.id} className="flex-row items-center gap-2">
                  <Text className="flex-1 text-sm text-ink/80" numberOfLines={1}>
                    {it.description}
                  </Text>
                  <Field
                    placeholder="₦ price"
                    value={prices[it.id] || ''}
                    onChangeText={(t) => setPrices((cur) => ({ ...cur, [it.id]: t }))}
                    keyboardType="decimal-pad"
                    className="w-40 py-3 text-base font-semibold"
                  />
                </View>
              ))}
            </View>

            {payTotal > 0 ? (
              <View className="flex-row justify-between border-t border-line pt-2">
                <Text className="text-sm text-muted">Total to this stall</Text>
                <Text className="text-sm font-bold text-ink">{naira(payTotal)}</Text>
              </View>
            ) : null}

            <View className="gap-2 border-t border-line pt-3">
              <Text className="ml-1 text-xs font-bold uppercase tracking-wide text-faint">Photo of the goods (required)</Text>
              <GoodsPhotos
                photos={photos}
                onChange={setPhotos}
                place={place}
                max={1}
                error={triedPay && photos.length === 0 ? 'Add a photo of what you bought to pay.' : undefined}
                hint="Take a clear photo of what you bought. It's your proof of purchase."
              />
            </View>

            <Button label={payStall ? `Pay ${payStall.name}` : 'Pay vendor'} busy={busy} disabled={!payStall} onPress={payVendor} />
          </View>
        ) : null}

        {isShopping ? <Button label="Finish shopping" variant="secondary" disabled={busy} onPress={() => act(() => api.finishShopping(order.id))} /> : null}
      </ScrollView>
      </KeyboardAvoidingView>

      <Modal visible={!!viewingUri} transparent animationType="fade" onRequestClose={() => setViewingUri(null)}>
        <Pressable onPress={() => setViewingUri(null)} className="flex-1 items-center justify-center bg-black/90 p-4">
          {viewingUri ? <Image source={{ uri: viewingUri }} className="h-full w-full" resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
