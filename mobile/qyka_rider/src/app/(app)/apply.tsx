import { useRouter } from 'expo-router';

import RiderRegistration from '@/components/agent/RiderRegistration';

// Apply to ride: the full rider registration. People reach it from sign-in (someone new), from the "this app is for riders"
// screen, and from a locked dashboard while they finish or fix their registration.
export default function Apply() {
  const router = useRouter();
  // Back to wherever they came from, or home: the app then sends them to the right screen for where they now stand.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const done = () => router.replace('/');
  return <RiderRegistration onExit={back} onDone={done} />;
}
