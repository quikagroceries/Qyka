import Svg, { Circle, Path } from 'react-native-svg';
import { ActivityIndicator, Pressable, TextInput, View, type ImageSourcePropType, type TextInputProps } from 'react-native';
import { Image } from '@/components/Image';
import { Text, TEXT_GROWTH } from '@/components/Text';
import { useT } from '@/lib/i18n';
import { cssInterop } from 'nativewind';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { Children, useEffect, useState } from 'react';
import { illustrationForItem } from '@/lib/foodVisuals';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';
import { useColors } from '@/lib/theme';
import GreenMap, { GREEN_MAP_BG } from '@/components/GreenMap';

// react-native-safe-area-context's view doesn't take className on its own.
cssInterop(SafeAreaView, { className: 'style' });
export { SafeAreaView };

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

// Class strings below are lifted from the web components in
// frontend/src/components/ui (Button, Card, StatTile, HeroBanner) so the app
// reads as the web's mobile view.

const VARIANTS = {
  primary: { box: 'bg-brand-orange active:bg-brand-orange-dark', text: 'text-[#1A1A1A]' },
  secondary: { box: 'border-2 border-brand-army bg-surface active:bg-brand-green/10', text: 'text-brand-army' },
  neutral: { box: 'bg-sunken active:bg-line-strong', text: 'text-ink' },
  outline: { box: 'border border-line-strong bg-surface active:bg-sunken', text: 'text-ink' },
} as const;

export function Button({
  label,
  onPress,
  busy,
  disabled,
  variant = 'primary',
  icon,
  className,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
  variant?: keyof typeof VARIANTS;
  icon?: ReactNode;
  className?: string;
}) {
  const v = VARIANTS[variant];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={off}
      className={cx('min-h-[54px] flex-row items-center justify-center gap-2 rounded-full px-6', v.box, off && 'opacity-50', className)}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
      {busy ? <ActivityIndicator color="#1A1A1A" size="small" /> : icon}
      <Text className={cx('text-base font-semibold', v.text)}>{label}</Text>
    </Pressable>
  );
}

/* ───────────────────────── The house look ─────────────────────────
 * Every screen is built from these, so the app can't drift apart again.
 * The page is plain cream; content sits on white cards with one border, one radius and one light shadow.
 * Colour means one thing each: orange = act on this / picked, green = money and done, red = a problem.
 * Decoration (pattern, green map, big drawings) only in empty states, money and first-time screens.
 */

/** Illustration sizes: a picture is only ever one of these. */
export const ART = {
  /** Inside a small tinted square (stat tiles, list rows). */
  tile: { width: 36, height: 36 },
  /** In an order or task card. */
  card: { width: 68, height: 68 },
  /** Top right of a screen's title. */
  header: { width: 104, height: 88 },
  /** Empty states and first-time screens: the picture leads. */
  hero: { width: 208, height: 160 },
} as const;

/** The soft square behind a small picture. Same meanings as everywhere: active, money or done, a problem, or quiet. */
export const TINT = {
  active: 'bg-brand-orange/15',
  done: 'bg-brand-green/15',
  problem: 'bg-red-50',
  quiet: 'bg-sunken',
} as const;

/** What a card is telling you, shown by its edge only. */
export type CardTone = 'plain' | 'action' | 'problem';
const CARD_EDGE: Record<CardTone, string> = {
  plain: 'border border-line',
  action: 'border-2 border-brand-orange/60',
  problem: 'border-2 border-red-300',
};
/** The one card look, for places that need the class string itself (Pressables, animated rows). */
export const cardClass = (tone: CardTone = 'plain') => cx('rounded-3xl bg-surface ios:shadow-sm', CARD_EDGE[tone]);

/** A white card. Pass onPress to make the whole card a button. */
export function Card({
  children,
  className,
  tone = 'plain',
  accent,
  onPress,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  tone?: CardTone;
  /** Old name for tone="action". */
  accent?: boolean;
  onPress?: () => void;
  delay?: number;
}) {
  const box = cx(cardClass(accent ? 'action' : tone), 'gap-2 p-5', className);
  if (onPress) {
    return (
      <Animated.View entering={FadeInDown.delay(delay).duration(380)}>
        <Pressable onPress={onPress} accessibilityRole="button" className={cx(box, 'active:bg-surface-2')} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}>
          {children}
        </Pressable>
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(380)} className={box}>
      {children}
    </Animated.View>
  );
}

/** Several rows in ONE card, split by dashed lines, instead of a stack of floating cards. */
export function ListCard({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    // The shadow sits on the outside layer: on iPhone, clipping the corners would also clip the shadow.
    <Animated.View entering={FadeInDown.delay(delay).duration(380)} className={cx(cardClass(), className)}>
      <View className="overflow-hidden rounded-3xl">
        {rows.map((row, i) => (
          <View key={i} className={i > 0 ? 'border-t border-dashed border-line-strong' : undefined}>
            {row}
          </View>
        ))}
      </View>
    </Animated.View>
  );
}

/** Nothing here yet: a big drawing, a title, a line, and maybe a button. */
export function EmptyState({ art, title, body, children, delay = 0 }: { art: ImageSourcePropType; title: string; body?: string; children?: ReactNode; delay?: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(400)} className={cardClass()}>
      <View className="items-center gap-1 overflow-hidden rounded-3xl px-6 py-10">
        <Image source={art} resizeMode="contain" style={ART.hero} />
        <Text className="mt-1 text-center text-base font-bold text-ink">{title}</Text>
        {body ? <Text className="text-center text-sm text-muted">{body}</Text> : null}
        {children ? <View className="mt-4 self-stretch">{children}</View> : null}
      </View>
    </Animated.View>
  );
}

/** Text colours on the green money card. */
export const MONEY_INK = 'text-[#FFF6EA]';
export const MONEY_MUTED = 'text-[#FFF6EA]/75';

/** Money always looks the same: the green street-map card with cream text. Pass onPress to make it a button. */
export function MoneyCard({ children, className, onPress, label, delay = 0 }: { children: ReactNode; className?: string; onPress?: () => void; /** Read aloud for the button. */ label?: string; delay?: number }) {
  const box = cx('overflow-hidden rounded-[28px] p-5', GREEN_MAP_BG, className);
  return (
    <Animated.View entering={FadeInDown.delay(delay).duration(450)}>
      {onPress ? (
        <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} className={box} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }], opacity: pressed ? 0.92 : 1 })}>
          <GreenMap />
          {children}
        </Pressable>
      ) : (
        <View className={box}>
          <GreenMap />
          {children}
        </View>
      )}
    </Animated.View>
  );
}

export function StatTile({ label, value, tone }: { label: string; value: string; tone?: 'green' }) {
  return (
    <View className="flex-1 rounded-2xl bg-sunken-2/70 p-3">
      <Text className="text-[10px] font-bold uppercase tracking-wide text-faint">{label}</Text>
      <Text className={cx('mt-1 text-xl font-extrabold', tone === 'green' ? 'text-brand-army' : 'text-ink')}>{value}</Text>
    </View>
  );
}

export function SectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View className="gap-0.5">
      <Text className="text-lg font-extrabold text-ink">{title}</Text>
      {subtitle ? <Text className="text-sm text-muted">{subtitle}</Text> : null}
    </View>
  );
}

export function ErrorBanner({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View className="rounded-2xl bg-red-50 px-4 py-3">
      <Text className="text-sm text-red-600">{message}</Text>
    </View>
  );
}

export function Field({ onFocus, onBlur, ...props }: TextInputProps) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  const t = useT();
  return (
    <TextInput
      placeholderTextColor={colors.faint}
      maxFontSizeMultiplier={TEXT_GROWTH.body}
      {...props}
      placeholder={props.placeholder ? t(props.placeholder) : props.placeholder}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      className={cx(
        'font-body border bg-surface px-5 py-4 text-base text-ink',
        focused ? 'border-brand-orange' : 'border-line',
        props.multiline ? 'rounded-3xl' : 'rounded-full',
        props.className,
      )}
    />
  );
}

/** Big centred digit entry for the 4-digit handover codes. */
export function CodeInput({ value, onChange, length = 4 }: { value: string; onChange: (v: string) => void; length?: number }) {
  const colors = useColors();
  return (
    <TextInput
      value={value}
      onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))}
      keyboardType="number-pad"
      maxLength={length}
      placeholder={'0'.repeat(length)}
      placeholderTextColor={colors.faint}
      maxFontSizeMultiplier={TEXT_GROWTH.headline}
      className="rounded-2xl bg-sunken py-3.5 text-center text-3xl font-extrabold tracking-[12px] text-ink"
    />
  );
}

const SUCCESS = new Set(['paid', 'delivered', 'closed']);
const PROBLEM = new Set(['cancelled', 'cancelled_unpaid', 'disputed']);

/** Same semantics as web's StatusBadge: green success, red problems, peach in progress. */
export function StatusBadge({ status }: { status: string }) {
  const problem = PROBLEM.has(status);
  const success = SUCCESS.has(status);
  const box = problem ? 'bg-red-50' : success ? 'bg-brand-green/10' : 'bg-brand-orange/15';
  const text = problem ? 'text-red-700' : success ? 'text-brand-army' : 'text-brand-orange-dark';
  const dot = problem ? 'bg-red-600' : success ? 'bg-brand-army' : 'bg-brand-orange';
  return (
    <View className={cx('flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-1', box)}>
      <View className={cx('h-1.5 w-1.5 rounded-full', dot)} />
      <Text className={cx('text-xs font-bold capitalize', text)}>{status.replaceAll('_', ' ')}</Text>
    </View>
  );
}

/** Photo, or the person's initial on a sunken disc (web's Avatar fallback). */
export function Avatar({ uri, name, className }: { uri?: string | null; name?: string | null; className?: string }) {
  if (uri) return <Image source={{ uri }} className={cx('h-10 w-10 rounded-full bg-sunken', className)} />;
  const initial = (name || '').trim().charAt(0).toUpperCase();
  return (
    <View className={cx('h-10 w-10 items-center justify-center rounded-full bg-brand-orange/15', className)}>
      {initial ? (
        <Text className="text-base font-bold text-brand-orange-dark">{initial}</Text>
      ) : (
        // No name and no photo yet: a plain person, not a question mark.
        <Svg width="50%" height="50%" viewBox="0 0 24 24" fill="none" stroke="#D9702F" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <Circle cx={12} cy={7} r={4} />
        </Svg>
      )}
    </View>
  );
}

/** A small illustrated tile for an item, like the web's list rows. */
export function ItemArt({ name, className }: { name: string; className?: string }) {
  return (
    <View className={cx('h-9 w-9 items-center justify-center rounded-xl bg-sunken-2 p-1', className)}>
      <Image source={illustrationForItem(name)} resizeMode="contain" className="h-full w-full" />
    </View>
  );
}

/** A gentle up-and-down drift, so illustrations feel alive instead of pasted on. */
export function Float({ children, className }: { children: ReactNode; className?: string }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withRepeat(withSequence(withTiming(-6, { duration: 1800, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.sin) })), -1);
  }, [y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View style={style} className={className}>
      {children}
    </Animated.View>
  );
}
