import { Stack } from 'expo-router';

import CallHost from '@/components/CallHost';
import PushTaps from '@/components/PushTaps';
import { useColors } from '@/lib/theme';

// Cream behind every screen in the app, so a transition never shows a white or black frame.
export default function AppLayout() {
  const colors = useColors();
  return (
    <>
      <PushTaps />
      <CallHost />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }} />
    </>
  );
}
