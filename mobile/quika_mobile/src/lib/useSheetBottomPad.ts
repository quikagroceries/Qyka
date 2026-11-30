import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Bottom padding for a bottom sheet: a comfortable gap PLUS whatever the phone's own bottom bar takes. That bar is tall with
 * the 3-button navigation and thin with gestures, and Android reports which, so this fits both without asking the person.
 */
export function useSheetBottomPad(gap = 24): number {
  return useSafeAreaInsets().bottom + gap;
}
