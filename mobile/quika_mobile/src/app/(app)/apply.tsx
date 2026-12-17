import { useRouter } from 'expo-router';

import AgentRegistration from '@/components/agent/AgentRegistration';

// Apply to become an agent, through the full registration. (Riders apply in their own app, Qyka Rider.) It lives outside the
// customer folder because people reach it from their own dashboard too (a locked one, while they finish or fix their
// registration), not just as customers.
export default function Apply() {
  const router = useRouter();
  // Back to wherever they came from, or home: the app then sends them to the right dashboard for where they now stand.
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const done = () => router.replace('/');
  return <AgentRegistration onExit={back} onDone={done} />;
}
