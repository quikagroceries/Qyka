import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';

import { Text } from '@/components/Text';
import { Field } from '@/components/ui';
import { api, type Bank } from '@/lib/api';
import { useSheetBottomPad } from '@/lib/useSheetBottomPad';
import { useSheetSpace } from '@/lib/useSheetSpace';

/**
 * Choose a bank by NAME (with search). Banks are identified to the payment system by a code, but nobody should have to know it:
 * the person picks "OPay" or "GTBank" and the app passes along the code. `value` is the chosen bank's code.
 */
export default function BankPicker({ value, onChange, placeholder = 'Choose the bank' }: { value: string; onChange: (bank: Bank) => void; placeholder?: string }) {
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const bottomPad = useSheetBottomPad();
  const { maxHeight, onLayout } = useSheetSpace();

  useEffect(() => {
    let alive = true;
    api.payoutBanks().then((b) => alive && setBanks(b)).catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, []);

  const chosen = banks?.find((b) => b.code === value) ?? null;
  const shown = (banks ?? []).filter((b) => !query.trim() || b.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={chosen ? `Bank: ${chosen.name}. Change` : 'Choose the bank'}
        className="flex-row items-center justify-between rounded-full border border-line bg-surface px-5 py-4 active:bg-sunken">
        <Text className={chosen ? 'text-base text-ink' : 'text-base text-faint'}>{chosen ? chosen.name : placeholder}</Text>
        <Text className="text-muted">▾</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} onLayout={onLayout} className="flex-1">
          <Animated.View entering={FadeIn.duration(180)} className="flex-1 justify-end bg-black/40">
            <Pressable className="flex-1" onPress={() => setOpen(false)} accessibilityLabel="Close" />
            <Animated.View entering={SlideInDown.duration(280)} style={{ paddingBottom: bottomPad }} className="gap-3 rounded-t-[32px] bg-canvas px-5 pt-3">
              <View className="h-1.5 w-10 self-center rounded-full bg-line-strong" />
              <Text className="text-center text-[22px] font-extrabold tracking-tight text-ink">Choose the bank</Text>
              <Field value={query} onChangeText={setQuery} placeholder="Search (e.g. OPay, GTB, Zenith)" autoCorrect={false} />
              <ScrollView style={{ maxHeight: Math.min(maxHeight - 120, 420) }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {shown.map((b) => (
                  <Pressable
                    key={b.code}
                    onPress={() => {
                      onChange(b);
                      setOpen(false);
                      setQuery('');
                    }}
                    accessibilityRole="button"
                    className="flex-row items-center justify-between border-b border-line py-3.5 active:bg-sunken">
                    <Text className={'text-base ' + (b.code === value ? 'font-bold text-ink' : 'text-ink')}>{b.name}</Text>
                    {b.code === value ? <Text className="text-base font-bold text-brand-orange-dark">✓</Text> : null}
                  </Pressable>
                ))}
                {!banks && !error ? <Text className="py-6 text-center text-muted">Loading banks…</Text> : null}
                {error ? <Text className="py-6 text-center text-sm font-semibold text-red-700">{error}</Text> : null}
                {banks && shown.length === 0 ? <Text className="py-6 text-center text-muted">No bank matches that.</Text> : null}
              </ScrollView>
            </Animated.View>
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
