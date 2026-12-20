import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Image } from '@/components/Image';
import { Text } from '@/components/Text';

import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';

import AgentChoicesSheet from '@/components/customer/AgentChoicesSheet';
import LiveTracking from '@/components/customer/LiveTracking';
import AgentProfileSheet from '@/components/customer/AgentProfileSheet';
import OrderIdChip from '@/components/OrderIdChip';
import OrderBackdrop from '@/components/customer/OrderBackdrop';
import { PROBLEM, Progress } from '@/components/customer/orderLook';
import PaymentChooser from '@/components/customer/PaymentChooser';
import { VoiceNotePlayer } from '@/components/VoiceNote';
import ListPhotos from '@/components/ListPhotos';
import WhatsAppOptIn from '@/components/customer/WhatsAppOptIn';
import { Avatar, Button, Card, Field, Float, ItemArt, SafeAreaView, SectionHeader, StatusBadge } from '@/components/ui';
import { naira, shortId } from '@/lib/format';
import { timeLeft, useNow } from '@/lib/notHere';
import { api, type ProposedAgent } from '@/lib/api';
import { useMarkets } from '@/lib/catalog';
import { orderStore, useOrder, useOrderState, useOrderSync } from '@/lib/orderStore';
import { useWallet, walletStore } from '@/lib/wallet';
import { CHAT, EXCEPTION, ON_THE_MOVE, PAID_OR_LATER, RATEABLE, UNPRICED, summarize } from '@/lib/orderStatus';
import type { AgentOrder, OrderItem, Purchase } from '@/lib/types';
import { DEV_TOOLS } from '@/lib/devFlags';
import { openWhatsApp } from '@/lib/whatsapp';

// Short two-tone headline per stage; the longer sentence from summarize() sits under it.
const HEADLINE: Record<string, [string, string]> = {
  draft: ['Your list is', 'not sent yet'],
  proposed: ['Finding you', 'an agent'],
  agent_assigned: ['Agent', 'assigned'],
  shopping: ['Shopping', 'in progress'],
  awaiting_payment: ['Time to', 'pay up'],
  paid: ['Paid, and', 'on the way to the hub'],
  dropped_at_hub: ['At the', 'market hub'],
  received_by_hub: ['Checked in at', 'the hub'],
  ready_for_pickup: ['Ready for', 'a rider'],
  packed: ['Ready for', 'a rider'],
  out_for_delivery: ['On its way', 'to you'],
  delivered: ['Delivered', 'with care'],
  closed: ['Delivered', 'with care'],
  cancelled: ['Order', 'cancelled'],
  cancelled_unpaid: ['Order', 'cancelled'],
  disputed: ['Order', 'under review'],
};

const art = {
  shopping: require('../../../../../assets/illustrations/agent-customer-conversation.webp'),
  moving: require('../../../../../assets/illustrations/dispatch-rider.webp'),
  done: require('../../../../../assets/illustrations/order-delivered.webp'),
  // Sent to someone else ("Deliver to someone else"): the receiver at her door instead of the customer.
  doneForSomeone: require('../../../../../assets/illustrations/deliver-to-someone.webp'),
  default: require('../../../../../assets/illustrations/shopper-agent.webp'),
};

// The timeline is built from the order's own timestamps, so it never claims a
// step the system hasn't recorded. Orders from before hubs existed keep the
// older packed/courier timeline.
type Row = { key: string; label: string; ts: (o: AgentOrder) => string | null };
const ROWS: Row[] = [
  { key: 'placed', label: 'Order placed', ts: (o) => o.created_at },
  { key: 'agent', label: 'Agent assigned & accepted', ts: (o) => o.agent_assigned_at },
  { key: 'paid', label: 'Final bill settled', ts: (o) => o.paid_at },
  { key: 'at_hub', label: 'Dropped at the market hub', ts: (o) => o.dropped_at_hub_at },
  { key: 'checked_in', label: 'Checked in at the hub', ts: (o) => o.hub_received_at },
  { key: 'ready', label: 'Ready for a rider', ts: (o) => o.packed_at },
  { key: 'rider', label: 'Rider assigned', ts: (o) => o.rider_claimed_at },
  { key: 'out', label: 'Out for delivery', ts: (o) => o.dispatched_at },
  { key: 'delivered', label: 'Delivered', ts: (o) => o.delivered_at },
];
const LEGACY_ROWS: Row[] = [
  { key: 'placed', label: 'Order placed', ts: (o) => o.created_at },
  { key: 'agent', label: 'Agent assigned & accepted', ts: (o) => o.agent_assigned_at },
  { key: 'paid', label: 'Final bill settled', ts: (o) => o.paid_at },
  { key: 'packed', label: 'Packed', ts: (o) => o.packed_at },
  { key: 'out', label: 'Out for delivery', ts: (o) => o.dispatched_at },
  { key: 'delivered', label: 'Delivered', ts: (o) => o.delivered_at },
];

const stamp = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const CURRENT_NOTE: Record<string, string> = {
  at_hub: 'Your agent is taking your order to the hub in the market.',
  checked_in: 'The hub is checking everything arrived.',
  ready: 'Being bagged up for your rider.',
  rider: 'Waiting for a rider to pick up your order.',
};

function Timeline({ order, onPreview }: { order: AgentOrder; onPreview: (u: string) => void }) {
  const legacy = !order.hub_id && (order.status === 'packed' || !!order.dispatched_at || !!order.delivered_at);
  const rows = legacy ? LEGACY_ROWS : ROWS;
  const current = rows.findIndex((r) => !r.ts(order));
  const photos = order.packing_photos || [];
  return (
    <View>
      {rows.map((r, i) => {
        const t = r.ts(order);
        const done = !!t;
        const isCurrent = i === current;
        const last = i === rows.length - 1;
        return (
          <View key={r.key} className="flex-row gap-3">
            <View className="items-center">
              <View className={'h-8 w-8 items-center justify-center rounded-full ' + (done ? 'bg-brand-army' : isCurrent ? 'bg-brand-orange' : 'bg-sunken')}>
                {done ? <Text className="font-extrabold text-canvas">✓</Text> : <View className="h-2 w-2 rounded-full bg-faint" />}
              </View>
              {!last ? <View className={'my-1 w-0.5 flex-1 ' + (done ? 'bg-brand-army/40' : 'bg-line-strong')} /> : null}
            </View>
            <View className={'flex-1 ' + (last ? '' : 'pb-5')}>
              <View className="flex-row flex-wrap items-center justify-between gap-x-2">
                <Text className={'font-semibold ' + (done || isCurrent ? 'text-ink' : 'text-faint')}>{r.label}</Text>
                {done ? <Text className="text-xs text-faint">{stamp(t!)}</Text> : null}
                {isCurrent ? (
                  <Text className="rounded-full bg-brand-orange/10 px-2 py-0.5 text-xs font-bold text-brand-orange-dark">In progress</Text>
                ) : null}
              </View>
              {isCurrent && CURRENT_NOTE[r.key] ? <Text className="mt-1 text-sm text-faint">{CURRENT_NOTE[r.key]}</Text> : null}
              {(r.key === 'at_hub' || r.key === 'packed') && done && photos.length > 0 ? (
                <View className="mt-2 flex-row flex-wrap gap-2">
                  {photos.map((u, k) => (
                    <Pressable key={u + k} onPress={() => onPreview(u)}>
                      <Image source={{ uri: u }} className="h-16 w-16 rounded-lg" />
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function ItemLine({ item, purchase, onPreview }: { item: OrderItem; purchase?: Purchase; onPreview: (u: string) => void }) {
  const bought = item.confirmed_price != null;
  const dropped = item.availability === 'dropped';
  const unavailable = !bought && item.availability === 'unavailable';
  const elsewhere = !bought && item.availability === 'buy_elsewhere';
  const overagePending = !bought && item.availability === 'overage_pending';
  return (
    <View className="gap-2 border-t border-dashed border-line-strong py-3">
      <View className="flex-row items-center gap-3">
        <View className={'h-7 w-7 items-center justify-center rounded-full ' + (bought ? 'bg-brand-green/10' : 'bg-sunken')}>
          {bought ? <Text className="font-extrabold text-brand-army">✓</Text> : null}
        </View>
        <ItemArt name={item.description} />
        <View className="flex-1">
          <Text className={'font-semibold ' + (bought || dropped ? 'text-faint ' : 'text-ink ') + (dropped ? 'line-through' : '')}>
            {item.quantity ? `${item.quantity} × ` : ''}
            {item.description}
          </Text>
          {bought ? (
            <Text className="text-sm text-brand-army">
              Bought for {naira(item.confirmed_price!)}
              {item.listed_price != null && Number(item.confirmed_price) < Number(item.listed_price) ? ` (saved ${naira(Number(item.listed_price) - Number(item.confirmed_price))})` : ''}
            </Text>
          ) : null}
          {dropped ? <Text className="text-sm text-faint">Left out · you won&apos;t pay for it</Text> : null}
          {elsewhere ? <Text className="text-sm text-muted">Your agent is checking another stall</Text> : null}
          {unavailable ? <Text className="text-sm font-semibold text-amber-700">Not found · your answer is needed above</Text> : null}
          {overagePending ? <Text className="text-sm font-semibold text-amber-700">Waiting for your approval of {naira(item.overage_requested_price ?? 0)}</Text> : null}
        </View>
        {purchase?.photo_ref ? (
          <Pressable onPress={() => onPreview(purchase.photo_ref!)}>
            <Image source={{ uri: purchase.photo_ref }} className="h-10 w-10 rounded-lg" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// UI only: the order's status lives in the shared order store; the rest of the actions update this screen's local copy.
export default function CustomerOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  // The order comes from the server and is asked for again every few seconds, so the agent, hub and rider moving it along show up here.
  useOrderSync(id);
  const { loaded, error: loadError } = useOrderState();
  const found = useOrder(id);
  const { markets } = useMarkets();

  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [agentInfo, setAgentInfo] = useState<ProposedAgent | null>(null);
  const [auth, setAuth] = useState<{ cap: string; spent: string } | null>(null);
  const [purchases, setPurchases] = useState<(Purchase & { status: string })[]>([]);
  const [rating, setRating] = useState<{ stars: number; comment: string | null } | null>(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [raise, setRaise] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [agentOpen, setAgentOpen] = useState(false);
  // Ticks so an item waiting on an answer shows an up-to-date "8 min left".
  const now = useNow();
  const [choicesOpen, setChoicesOpen] = useState(false);
  const [agentNotice, setAgentNotice] = useState('');

  const status = found?.status;
  const agentId = found?.agent_id;
  const proposedId = found?.proposed_agent_id;
  const depositPaidAt = found?.deposit_paid_at;
  const itemsTotal = found?.items_total;
  const needsMoney = status === 'proposed' ? !depositPaidAt : status === 'awaiting_payment';

  // The wallet balance is shared with the wallet screen; it is asked for again whenever a payment is due, and on coming back from adding money.
  const { balance: walletBalance } = useWallet();
  const wallet = walletBalance ?? '0';
  const loadWallet = useCallback(() => walletStore.refreshBalance(), []);
  useEffect(() => {
    if (!needsMoney) return;
    void walletStore.refreshBalance();
    const t = setInterval(() => void walletStore.refreshBalance(), 5000);
    return () => clearInterval(t);
  }, [needsMoney]);

  // Who the agent is: the proposed one until accepted, then the assigned one.
  useEffect(() => {
    if (!id || !status) return;
    const req = status === 'proposed' ? (depositPaidAt ? api.getProposedAgent(id) : null) : agentId ? api.getOrderAgent(id) : null;
    if (!req) return;
    let alive = true;
    req.then((a) => alive && setAgentInfo(a)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, status, agentId, proposedId, depositPaidAt]);

  // The spending cap and each stall payment (with its photo), once shopping has started.
  useEffect(() => {
    if (!id || !status || !(status === 'shopping' || status === 'awaiting_payment' || PAID_OR_LATER.has(status))) return;
    let alive = true;
    api.getAuthorization(id).then((a) => alive && setAuth(a)).catch(() => undefined);
    api.getPurchases(id).then((p) => alive && setPurchases(p)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, status, itemsTotal]);

  useEffect(() => {
    if (!id || !status || !RATEABLE.has(status)) return;
    let alive = true;
    api.getRating(id).then((r) => alive && r && setRating({ stars: r.stars, comment: r.comment })).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, status]);

  // Runs something on the server, then reloads the order. Any failure is shown at the top of the page.
  const act = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setProblem('');
    try {
      await fn();
      await orderStore.load(id);
      after?.();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!found) {
    return (
      <SafeAreaView className="flex-1 items-center justify-center gap-4 bg-canvas px-8" edges={['top', 'bottom']}>
        <Text className="text-center text-base text-muted">{loaded && loadError ? loadError : loaded ? "We couldn't find that order." : 'Loading your order…'}</Text>
        <Button label="Back" variant="outline" onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer'))} />
      </SafeAreaView>
    );
  }

  const order: AgentOrder = found;
  const items = order.items;
  const depositPaid = !!order.deposit_paid_at;
  const market = { name: markets.find((m) => m.id === order.market_id)?.name };
  const agent = order.agent_id && agentInfo ? { ...agentInfo, avatar_url: agentInfo.avatar_url ?? null } : null;
  const proposed = status === 'proposed' && depositPaid && agentInfo ? { ...agentInfo, avatar_url: agentInfo.avatar_url ?? null } : null;

  const needsDeposit = Number(order.deposit_amount) > 0 && !depositPaid;
  const priced = !UNPRICED.has(order.status);
  const amountDue = priced ? Math.max(0, Number(order.grand_total) - (depositPaid ? Number(order.deposit_amount) : 0)) : 0;
  const paidOrLater = PAID_OR_LATER.has(order.status);
  const exception = EXCEPTION.has(order.status);
  const showFeed = order.status === 'shopping' || order.status === 'awaiting_payment';
  const overages = items.filter((it) => it.availability === 'overage_pending');
  const notHere = items.filter((it) => it.confirmed_price == null && it.availability === 'unavailable');
  const canChat = CHAT.has(order.status);
  const riderSaysDelivered = order.status === 'out_for_delivery' && !!order.rider_delivered_at;
  const purchaseFor = (it: OrderItem) => purchases.find((p) => p.id === it.vendor_transfer_id);
  const image = order.status === 'delivered' || order.status === 'closed' ? (order.recipient_name ? art.doneForSomeone : art.done) : ON_THE_MOVE.has(order.status) ? art.moving : showFeed ? art.shopping : art.default;
  const fees = Number(order.combined_fee) + Number(order.emtl_total) + Number(order.transfer_fees_total);
  // Pays from the wallet, then reloads the order (the server answers a payment with just a receipt) and the balance.
  const payFromWallet = (pay: () => Promise<unknown>) => async () => {
    await pay();
    await orderStore.load(order.id);
    void loadWallet();
  };
  // Development only: the server's dev wallet top-up.
  const topUp = DEV_TOOLS
    ? async (missing: number) => {
        await api.fundWalletDev(Math.ceil(missing));
        await loadWallet();
      }
    : undefined;

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={['top', 'bottom']}>
      <OrderBackdrop />
      <ScrollView contentContainerClassName="gap-5 px-5 pb-10 pt-3" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Animated.View entering={FadeInUp.duration(450)} className="flex-row items-center justify-between">
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/customer'))}
            hitSlop={10}
            accessibilityLabel="Back"
            className="h-11 w-11 items-center justify-center rounded-full bg-surface ios:shadow-sm active:bg-sunken">
            <Text className="text-2xl text-ink">‹</Text>
          </Pressable>
          <OrderIdChip id={order.id} />
          <View className="h-11 w-11" />
        </Animated.View>

        <View className="items-center gap-2">
          <Animated.View entering={FadeInDown.duration(500)}>
            <Float>
              <Image source={image} resizeMode="contain" style={{ width: 190, height: 140 }} />
            </Float>
          </Animated.View>
          <Animated.View entering={FadeInDown.delay(100).duration(500)} className="w-full items-center gap-3">
            <Text className="text-center text-[30px] font-extrabold leading-[36px] tracking-tight text-ink">
              {(HEADLINE[order.status] ?? ['Your', 'order'])[0]}
              {'\n'}
              <Text className="text-[30px] font-extrabold leading-[36px] tracking-tight text-brand-orange-dark">{(HEADLINE[order.status] ?? ['Your', 'order'])[1]}</Text>
            </Text>
            <Text className="max-w-[300px] text-center text-base leading-6 text-muted">{summarize(order, market.name)}</Text>
            <View className="flex-row flex-wrap items-center justify-center gap-2">
              <StatusBadge status={order.status} />
              <View className="rounded-full border border-line-strong bg-surface px-3 py-1">
                <Text className="text-xs font-bold text-ink">
                  {market.name || 'Market'} · {items.length} item{items.length === 1 ? '' : 's'}
                </Text>
              </View>
              {order.recipient_name ? (
                <View className="rounded-full bg-brand-green/15 px-3 py-1">
                  <Text className="text-xs font-bold text-brand-army">For {order.recipient_name}</Text>
                </View>
              ) : null}
            </View>
            {!PROBLEM.has(order.status) ? (
              <View style={{ alignSelf: 'stretch' }}>
                <Progress status={order.status} labels />
              </View>
            ) : null}
            {agent && !exception ? (
              <Pressable
                onPress={() => setAgentOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="View agent profile"
                className="flex-row items-center gap-2.5 rounded-full border border-line-strong bg-surface py-1 pl-1 pr-3 active:bg-sunken"
                style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                <Avatar uri={agent.avatar_url} name={agent.full_name} className="h-9 w-9" />
                <View>
                  <Text className="text-[10px] font-bold uppercase tracking-wide text-faint">Your agent</Text>
                  <Text className="text-sm font-bold text-ink">{agent.full_name || 'Your agent'}</Text>
                </View>
                <Text className="text-lg text-brand-orange-dark">›</Text>
              </Pressable>
            ) : null}
            {canChat ? <Button label="Chat with agent" className="self-stretch" onPress={() => router.push(`/customer/chat/${id}`)} /> : null}
          </Animated.View>
        </View>

        {!exception && order.status !== 'delivered' && order.status !== 'closed' ? <WhatsAppOptIn /> : null}

        {problem ? (
          <View className="rounded-2xl bg-red-50 px-4 py-3">
            <Text className="text-sm font-semibold text-red-700">{problem}</Text>
          </View>
        ) : null}

        {exception ? (
          <View className="gap-1 rounded-3xl bg-red-50 p-5">
            <Text className="text-xs font-bold uppercase tracking-wide text-red-700">{order.status === 'disputed' ? 'Order under review' : 'Order cancelled'}</Text>
            <Text className="text-ink/80">
              {order.status === 'disputed'
                ? 'Our team is looking into this order. If you have photos or details that could help, send them in chat or message us on WhatsApp.'
                : order.status === 'cancelled_unpaid'
                  ? "This order was cancelled after payment wasn't completed in time."
                  : 'This order was cancelled.'}
            </Text>
            {order.status === 'disputed' ? (
              <Button label="Message us on WhatsApp" variant="outline" className="mt-3" onPress={() => openWhatsApp(`Hi Qyka, about order #${shortId(order.id)}: `)} />
            ) : (
              <Button label="Order again" className="mt-3" onPress={() => router.push(`/customer/new-order?again=${order.id}&at=${Date.now()}`)} />
            )}
          </View>
        ) : (
          <>
            {notHere.map((item) => {
              const left = timeLeft(item.answer_by, now);
              const agentFirst = agent?.full_name?.split(' ')[0] || 'Your agent';
              return (
                <View key={item.id} className="gap-3 rounded-3xl bg-brand-orange/[0.12] p-5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-xs font-bold uppercase tracking-wide text-brand-orange-dark">Your answer is needed</Text>
                    {left ? <Text className="text-xs font-semibold text-muted">{left}</Text> : null}
                  </View>
                  <View className="flex-row items-center gap-3">
                    <ItemArt name={item.description} />
                    <View className="flex-1">
                      <Text className="font-semibold text-ink">
                        {item.quantity ? `${item.quantity} × ` : ''}
                        {item.description}
                      </Text>
                      <Text className="text-sm text-muted">
                        {agentFirst} couldn&apos;t find it{item.unavailable_note ? `: ${item.unavailable_note}` : ''}.
                      </Text>
                    </View>
                  </View>
                  <View className="flex-row gap-2">
                    <Button label="Leave it out" variant="neutral" className="flex-1" disabled={busy} onPress={() => act(() => api.decideItem(order.id, item.id, 'dropped'))} />
                    <Button label="Try another stall" className="flex-1" disabled={busy} onPress={() => act(() => api.decideItem(order.id, item.id, 'buy_elsewhere'))} />
                  </View>
                  <Text className="text-xs text-muted">No answer in time? We&apos;ll leave it out, and you won&apos;t pay for it.</Text>
                </View>
              );
            })}

            {overages.map((item) => {
              const extra = Number(item.overage_requested_price) - Number(item.listed_price);
              return (
                <View key={item.id} className="gap-2 rounded-3xl bg-brand-orange/[0.12] p-5">
                  <Text className="text-xs font-bold uppercase tracking-wide text-brand-orange-dark">Price approval needed</Text>
                  <Text className="font-semibold text-ink">{item.description}</Text>
                  <Text className="text-sm text-muted">
                    {naira(item.overage_requested_price ?? 0)} at the stall · {naira(extra)} over your {naira(item.listed_price ?? 0)}
                  </Text>
                  <View className="flex-row gap-2">
                    <Button label={`Approve extra ${naira(extra)}`} className="flex-1" disabled={busy} onPress={() => act(() => api.decideOverage(order.id, item.id, 'approved'))} />
                    <Button label="Skip this item" variant="neutral" className="flex-1" disabled={busy} onPress={() => act(() => api.decideOverage(order.id, item.id, 'declined'))} />
                  </View>
                </View>
              );
            })}

            {needsDeposit ? (
              <View className="gap-3 rounded-3xl bg-brand-orange/[0.12] p-5">
                <Text className="text-xs font-bold uppercase tracking-wide text-brand-orange-dark">Pay for your order</Text>
                <Text className="text-sm text-ink/80">
                  {order.status === 'proposed' ? 'Pay the estimate before you can see and accept your shopping agent.' : 'Pay the estimate before shopping can start.'}
                </Text>
                <Text className="text-sm text-ink/80">Your agent pays the stalls from it. Whatever isn&apos;t spent goes back to your wallet when shopping is done.</Text>
                <PaymentChooser amountDue={Number(order.deposit_amount)} walletBalance={wallet} onPayWallet={payFromWallet(() => api.payDeposit(order.id))} onTopUp={topUp} />
              </View>
            ) : null}

            {order.status === 'draft' ? (
              <Card accent>
                {order.agent_wait_since ? (
                  <>
                    <Text className="text-lg font-bold text-ink">{"We'll tell you when an agent is free"}</Text>
                    <Text className="text-sm text-muted">
                      {"Every agent at this market is busy. As soon as one is free, we'll suggest them here and send you a notification. Your order is saved."}
                    </Text>
                  </>
                ) : (
                  <>
                    <Text className="text-lg font-bold text-ink">No agent is free right now</Text>
                    <Text className="text-sm text-muted">
                      {`Every agent at this market is busy. We can tell you the moment one is free, or you can cancel${depositPaid ? ' and your money goes back to your wallet' : ''}.`}
                    </Text>
                    <Button label="Tell me when an agent is free" disabled={busy} onPress={() => act(() => api.waitForAgent(order.id))} />
                  </>
                )}
              </Card>
            ) : null}

            {order.status === 'proposed' && !needsDeposit ? (
              <Card accent>
                <Text className="text-lg font-bold text-ink">Your shopping agent</Text>
                {proposed ? (
                  <Pressable onPress={() => setAgentOpen(true)} className="flex-row items-center gap-3 active:opacity-70">
                    <Avatar uri={proposed.avatar_url} name={proposed.full_name} className="h-14 w-14" />
                    <View className="flex-1">
                      <Text className="font-semibold text-ink">
                        {proposed.full_name || 'Unnamed agent'}
                        {proposed.verified ? <Text className="text-brand-army"> ✓</Text> : null}
                      </Text>
                      <Text className="text-sm text-muted">
                        {proposed.rating != null ? `★ ${proposed.rating.toFixed(1)} (${proposed.rating_count})` : 'New agent'} · {proposed.orders_completed ?? 0} orders
                      </Text>
                      <Text className="text-xs font-semibold text-brand-orange-dark">See profile ›</Text>
                    </View>
                  </Pressable>
                ) : (
                  <Text className="text-sm text-faint">Looking for an available agent…</Text>
                )}
                <View className="flex-row gap-2">
                  <Button label="Accept" className="flex-1" disabled={busy || !proposed} onPress={() => act(() => api.acceptAgent(order.id))} />
                  <Button
                    label="See another"
                    variant="neutral"
                    className="flex-1"
                    disabled={busy || !proposed}
                    onPress={() =>
                      act(async () => {
                        setAgentNotice('');
                        const r = await api.seeAnotherAgent(order.id);
                        if (r.outcome === 'choose') setChoicesOpen(true);
                        else if (r.outcome === 'only_option') setAgentNotice(`${proposed?.full_name?.split(' ')[0] || 'This agent'} is the only agent free at this market right now.`);
                      })
                    }
                  />
                </View>
                {agentNotice ? <Text className="text-sm text-muted">{agentNotice}</Text> : null}
              </Card>
            ) : null}

            {!paidOrLater && !showFeed ? (
              <>
                <Card>
                  <SectionHeader title={`Your list (${items.length})`} />
                  {order.voice_note_url ? <VoiceNotePlayer source={order.voice_note_url} seconds={order.voice_note_seconds} label="Your voice note" /> : null}
                  {order.list_photos?.length ? <ListPhotos photos={order.list_photos} label="Your list photo" /> : null}
                  {items.map((it) => (
                    <View key={it.id} className="flex-row items-center gap-3 border-t border-dashed border-line-strong py-2.5">
                      <ItemArt name={it.description} />
                      <View className="flex-1">
                        <Text className="text-sm font-semibold text-ink">{it.quantity ? `${it.quantity} × ` : ''}{it.description}</Text>
                        {it.requested_note ? <Text className="text-xs text-faint">{it.requested_note}</Text> : null}
                      </View>
                    </View>
                  ))}
                </Card>
                <Card>
                  <SectionHeader title="Order estimate" />
                  <View className="flex-row justify-between"><Text className="text-muted">Goods estimate</Text><Text className="font-semibold text-muted">{naira(order.goods_estimate)}</Text></View>
                  <View className="flex-row justify-between"><Text className="text-muted">Delivery quote</Text><Text className="font-semibold text-muted">{naira(order.delivery_quote ?? 0)}</Text></View>
                  {depositPaid ? <View className="flex-row justify-between"><Text className="text-muted">Paid upfront</Text><Text className="font-semibold text-muted">{naira(order.deposit_amount)}</Text></View> : null}
                  <Text className="text-xs text-faint">The final bill is set once shopping is finished. Whatever isn&apos;t spent goes back to your wallet.</Text>
                </Card>
              </>
            ) : null}

            {order.status === 'shopping' && auth ? (
              <Card>
                <SectionHeader title="Spending approval" />
                <View className="flex-row justify-between"><Text className="text-muted">Cap</Text><Text className="font-semibold text-ink">{naira(auth.cap)}</Text></View>
                <View className="flex-row justify-between"><Text className="text-muted">Spent so far</Text><Text className="font-semibold text-ink">{naira(auth.spent)}</Text></View>
                <Field placeholder="Amount to approve (₦)" value={raise} onChangeText={setRaise} keyboardType="decimal-pad" />
                <Button
                  label="Approve increase"
                  disabled={busy || !(Number(raise) > 0)}
                  onPress={() =>
                    act(async () => {
                      setAuth(await api.raiseCap(order.id, Number(raise)));
                      setRaise('');
                    })
                  }
                />
              </Card>
            ) : null}

            {order.status === 'awaiting_payment' ? (
              <Card>
                <SectionHeader title="Pay the difference" />
                <Text className="text-sm leading-5 text-muted">Your final bill came in above what you paid upfront, after a price rise you approved or an item you added.</Text>
                {order.payment_window_expires_at ? (
                  <Text className="text-sm leading-5 text-muted">
                    Pay by <Text className="font-bold text-ink">{new Date(order.payment_window_expires_at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</Text>, or the order is cancelled.
                  </Text>
                ) : null}
                <PaymentChooser amountDue={amountDue} walletBalance={wallet} onPayWallet={payFromWallet(() => api.payBalance(order.id))} onTopUp={topUp} />
              </Card>
            ) : null}

            {priced ? (
              <Card>
                <SectionHeader title="Your bill" />
                <View className="flex-row justify-between"><Text className="text-muted">Items</Text><Text className="font-semibold text-ink">{naira(order.items_total)}</Text></View>
                <View className="flex-row justify-between"><Text className="text-muted">Service &amp; fees</Text><Text className="font-semibold text-ink">{naira(fees)}</Text></View>
                <View className="flex-row justify-between"><Text className="text-muted">Delivery</Text><Text className="font-semibold text-ink">{naira(order.delivery_fee)}</Text></View>
                {depositPaid && !paidOrLater ? <View className="flex-row justify-between"><Text className="text-muted">Paid upfront</Text><Text className="font-semibold text-ink">-{naira(order.deposit_amount)}</Text></View> : null}
                <View className="flex-row justify-between border-t border-line pt-2"><Text className="font-bold text-ink">{paidOrLater ? 'Total' : 'Amount due'}</Text><Text className="font-bold text-ink">{naira(paidOrLater ? order.grand_total : amountDue)}</Text></View>
                {paidOrLater && depositPaid ? <Text className="text-xs text-faint">Paid upfront. Anything not spent went back to your wallet.</Text> : null}
              </Card>
            ) : null}

            {order.status === 'out_for_delivery' && !riderSaysDelivered ? <LiveTracking orderId={order.id} /> : null}

            {paidOrLater ? (
              <Card>
                <Text className="mb-2 font-bold text-ink">Order status</Text>
                <Timeline order={order} onPreview={setPreview} />
                {order.handover_code && order.status !== 'delivered' && order.status !== 'closed' ? (
                  <View className="mt-4 items-center rounded-2xl border border-dashed border-brand-orange/40 bg-brand-orange/[0.08] p-4">
                    <Text className="text-center text-sm font-semibold text-muted">
                      {order.recipient_name
                        ? `We've texted ${order.recipient_name} this code. They give it to the rider when the order arrives.`
                        : 'Give this code to the rider when they hand you your order'}
                    </Text>
                    <Text className="mt-1 text-3xl font-extrabold tracking-[8px] text-brand-orange-dark">{order.handover_code}</Text>
                  </View>
                ) : null}
                {riderSaysDelivered && !confirming ? (
                  <Text className="mt-4 rounded-2xl bg-brand-orange/[0.12] px-4 py-3 text-center text-sm font-semibold text-ink">Your rider says your order has been handed over. Please confirm below.</Text>
                ) : null}
                {order.status === 'out_for_delivery' && !confirming ? <Button label="Confirm delivery received" className="mt-4" onPress={() => setConfirming(true)} /> : null}
                {order.status === 'out_for_delivery' && confirming ? (
                  <View className="mt-4 gap-2 rounded-2xl bg-brand-orange/[0.12] p-4">
                    <Text className="text-sm font-semibold text-ink/80">This releases payment to your agent. Confirm you&apos;ve received everything?</Text>
                    <View className="flex-row gap-2">
                      <Button label="Cancel" variant="neutral" className="flex-1" onPress={() => setConfirming(false)} />
                      <Button label="Yes, confirm" className="flex-1" disabled={busy} onPress={() => act(() => api.confirmDelivery(order.id), () => setConfirming(false))} />
                    </View>
                  </View>
                ) : null}
                {order.status === 'delivered' || order.status === 'closed' ? (
                  <>
                    <Text className="mt-4 rounded-lg bg-brand-green/10 px-3 py-2 text-center text-sm font-semibold text-brand-army">Delivered. Thanks for shopping with Qyka!</Text>
                    <Button label="Order again" className="mt-3" onPress={() => router.push(`/customer/new-order?again=${order.id}&at=${Date.now()}`)} />
                  </>
                ) : null}
              </Card>
            ) : null}

            {showFeed || paidOrLater ? (
              <Card>
                <SectionHeader title={paidOrLater ? 'What was bought' : 'Live from the market'} />
                {items.map((it) => (
                  <ItemLine key={it.id} item={it} purchase={purchaseFor(it)} onPreview={setPreview} />
                ))}
              </Card>
            ) : null}

            {order.status === 'draft' || order.status === 'proposed' ? (
              confirmingCancel ? (
                <View className="gap-2 rounded-3xl border border-line bg-surface p-4">
                  <Text className="text-sm font-semibold text-ink">Cancel this order?</Text>
                  <View className="flex-row gap-2">
                    <Button label="Keep it" variant="neutral" className="flex-1" onPress={() => setConfirmingCancel(false)} />
                    <Button label="Yes, cancel" variant="outline" className="flex-1" disabled={busy} onPress={() => act(() => api.cancelOrder(order.id), () => setConfirmingCancel(false))} />
                  </View>
                </View>
              ) : (
                <Pressable onPress={() => setConfirmingCancel(true)} hitSlop={8} className="items-center py-2">
                  <Text className="text-sm font-bold text-red-700">Cancel this order</Text>
                </Pressable>
              )
            ) : null}

            {RATEABLE.has(order.status) ? (
              <Card>
                <SectionHeader title="Rate your agent" />
                <View className="items-center">
                  <Image source={require('../../../../../assets/illustrations/review-rating-bubble.webp')} resizeMode="contain" className="h-20 w-28" />
                </View>
                {rating ? (
                  <View className="gap-1">
                    <Text className="text-lg text-brand-orange-dark">{'★'.repeat(rating.stars)}{'☆'.repeat(5 - rating.stars)}</Text>
                    {rating.comment ? <Text className="text-sm text-muted">{rating.comment}</Text> : null}
                  </View>
                ) : (
                  <>
                    <View className="flex-row gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Pressable key={n} onPress={() => setStars(n)} hitSlop={6}>
                          <Text className={'text-3xl ' + (n <= stars ? 'text-brand-orange' : 'text-line-strong')}>★</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Field placeholder="Tell us how it went (optional)" value={comment} onChangeText={setComment} multiline />
                    <Button
                      label="Submit rating"
                      disabled={busy}
                      onPress={() =>
                        act(async () => {
                          const given = stars || 5;
                          await api.rateAgent(order.id, given, comment.trim() || null);
                          setRating({ stars: given, comment: comment.trim() || null });
                          setStars(0);
                          setComment('');
                        })
                      }
                    />
                  </>
                )}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>

      <AgentProfileSheet
        person={agent ?? proposed}
        orderId={agent ? order.id : undefined}
        visible={agentOpen}
        onClose={() => setAgentOpen(false)}
        onChat={canChat ? () => router.push(`/customer/chat/${id}`) : undefined}
        onChoose={!agent && proposed ? () => void act(() => api.acceptAgent(order.id)) : undefined}
        chooseLabel={proposed ? `Accept ${proposed.full_name?.split(' ')[0] || 'agent'}` : undefined}
      />
      <AgentChoicesSheet
        orderId={order.id}
        visible={choicesOpen}
        onClose={() => setChoicesOpen(false)}
        onChosen={() => {
          setChoicesOpen(false);
          void orderStore.load(order.id);
        }}
      />

      <Modal visible={!!preview} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <Pressable onPress={() => setPreview(null)} className="flex-1 items-center justify-center bg-black/90 p-4">
          {preview ? <Image source={{ uri: preview }} className="h-full w-full" resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
