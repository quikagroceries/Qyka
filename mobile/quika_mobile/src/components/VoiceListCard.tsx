import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, View } from 'react-native';

import { Text } from '@/components/Text';
import { VoiceNotePlayer } from '@/components/VoiceNote';
import ListPhotos from '@/components/ListPhotos';
import { Button, Card, Field, ItemArt } from '@/components/ui';
import { parseListLine } from '@/lib/parseListLine';
import { naira } from '@/lib/format';
import type { AgentOrder } from '@/lib/types';

/*
 * For the agent, on an order whose list was said as a voice note or sent as photos of a handwritten list: play or read it, and (before buying anything) write it up as
 * list items, one per line, so each can be bought, paid for and photographed like a typed list. Once written up, the
 * note stays here to listen to again while shopping.
 *
 * A price the agent writes ("Tomatoes 2000") is what the customer said they expect to pay. It is kept as the item's note
 * ("About ₦2,000"), not as a price: every item shares the customer's budget, so the estimate and deposit don't change.
 */

const priceNote = (price: number | null) => (price != null ? `About ${naira(price)}` : undefined);
export default function VoiceListCard({
  order,
  busy,
  onSave,
  onNeedRoom,
}: {
  order: AgentOrder;
  busy: boolean;
  /** Scroll the page down by this many points: keeps the write-up box above the keyboard while the list grows. */
  onNeedRoom?: (dy: number) => void;
  onSave: (items: { description: string; quantity?: number; requested_note?: string }[]) => void;
}) {
  const [text, setText] = useState('');
  const box = useRef<ComponentRef<typeof View>>(null);
  const typing = useRef(false);
  const keyboardTop = useRef<number | null>(null);

  // The box sits low on the page and grows a line at a time, so after the keyboard opens, and as each line is added,
  // scroll just enough that the whole box (and the line being typed) stays in sight above the keyboard.
  const keepInSight = () => {
    const top = keyboardTop.current;
    if (!typing.current || top == null || !onNeedRoom) return;
    box.current?.measureInWindow((_x, y, _w, h) => {
      const hidden = y + h + 16 - top;
      if (hidden > 0) onNeedRoom(hidden);
    });
  };
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboardTop.current = e.endCoordinates.screenY;
      keepInSight();
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTop.current = null;
    });
    return () => {
      show.remove();
      hide.remove();
    };
  });
  const nothingBought = order.items.every((i) => i.confirmed_price == null);
  // Still the single "Everything in my voice note" item the customer's order arrived with.
  const needsWriteUp = nothingBought && order.items.length === 1 && order.items[0].listed_price == null;
  const canWrite = needsWriteUp && ['agent_assigned', 'shopping'].includes(order.status);
  const lines = useMemo(
    () =>
      text
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map(parseListLine)
        .filter((p) => p.description),
    [text],
  );

  const photos = order.list_photos ?? [];
  if (!order.voice_note_url && photos.length === 0) return null;
  const heard = !!order.voice_note_url;
  return (
    <Card accent={canWrite}>
      <Text className="text-base font-extrabold text-ink">
        {canWrite ? (heard ? 'Listen, then write up the list' : 'Read the photo, then write up the list') : heard ? 'The customer’s voice note' : 'The customer’s list photo'}
      </Text>
      <Text className="text-sm leading-5 text-muted">
        {canWrite
          ? heard
            ? 'The customer said their list. Write each thing on its own line, like "2 paint of garri" (add a price if they said one). Then you can buy and pay for them one by one.'
            : 'The customer sent a photo of their list. Write each thing on its own line, like "2 paint of garri" (add a price if they wrote one). If you can’t read something, ask them in the chat.'
          : heard
            ? 'Play it again any time while you shop.'
            : 'Look at it again any time while you shop.'}
      </Text>
      {heard ? <VoiceNotePlayer source={order.voice_note_url!} seconds={order.voice_note_seconds} label="Voice list" /> : null}
      <ListPhotos photos={photos} />
      {canWrite ? (
        <>
          <View ref={box}>
          <Field
            multiline
            onFocus={() => {
              typing.current = true;
              keepInSight();
            }}
            onBlur={() => {
              typing.current = false;
            }}
            onContentSizeChange={() => keepInSight()}
            value={text}
            onChangeText={setText}
            placeholder={'2 paint of garri\nTomatoes\nSmall pepper'}
            textAlignVertical="top"
            autoCapitalize="sentences"
            className="min-h-[140px]"
          />
          </View>
          {lines.length > 0 ? (
            <View>
              {lines.map((p, i) => (
                <View key={i} className="flex-row items-center gap-3 border-t border-dashed border-line-strong py-2">
                  <ItemArt name={p.description} />
                  <Text className="flex-1 text-sm font-semibold text-ink" numberOfLines={1}>
                    {p.description}
                    {p.quantity != null ? <Text className="text-xs text-faint"> ×{p.quantity}</Text> : null}
                  </Text>
                  {p.price != null ? <Text className="text-xs text-muted">{priceNote(p.price)}</Text> : null}
                </View>
              ))}
            </View>
          ) : null}
          <Button
            label={lines.length ? `Save the list (${lines.length} item${lines.length === 1 ? '' : 's'})` : 'Save the list'}
            busy={busy}
            disabled={lines.length === 0}
            onPress={() =>
              onSave(
                lines.map((p) => ({
                  description: p.description,
                  ...(p.quantity != null ? { quantity: p.quantity } : {}),
                  ...(p.price != null ? { requested_note: priceNote(p.price) } : {}),
                })),
              )
            }
          />
        </>
      ) : null}
    </Card>
  );
}
