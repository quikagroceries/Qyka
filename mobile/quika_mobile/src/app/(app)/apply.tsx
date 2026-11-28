import { useLocalSearchParams, useRouter } from 'expo-router';

import AgentRegistration from '@/components/agent/AgentRegistration';
import RiderRegistration from '@/components/agent/RiderRegistration';

// Apply to become an agent or a rider, each through its own full registration. It lives outside the customer folder because
// people reach it from their own dashboard too (a locked one, while they finish or fix their registration), not just as customers.
export default function Apply() {
  const router = useRouter();
  const { role } = useLocalSearchParams<{ role?: string }>();
  // Back to wherever they came from, or home: the app then sends them to the right dashboard for where they now stand.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const done = () => router.replace('/');
  return role === 'rider' ? <RiderRegistration onExit={back} onDone={done} /> : <AgentRegistration onExit={back} onDone={done} />;
}
