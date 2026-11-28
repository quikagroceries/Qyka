import { useState } from 'react';
import { Platform, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardHeight } from '@/lib/useKeyboardHeight';

const HANDLE_AND_PADDING = 56;

/**
 * How tall a bottom sheet's scrolling content may be, so the whole form stays reachable with the keyboard open.
 * Android shrinks the Modal's window when the keyboard opens (so what its root measures is what is left); iOS does not
 * (so the keyboard's height is taken off the screen's). Put `onLayout` on the sheet's full-screen root view.
 */
export function useSheetSpace() {
  const { height: screen } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const [rootHeight, setRootHeight] = useState(0);
  const available = Platform.OS === 'android' ? (rootHeight || screen) : screen - keyboard;
  return {
    keyboard,
    maxHeight: Math.max(available - insets.top - HANDLE_AND_PADDING, 200),
    onLayout: (e: LayoutChangeEvent) => setRootHeight(e.nativeEvent.layout.height),
  };
}
