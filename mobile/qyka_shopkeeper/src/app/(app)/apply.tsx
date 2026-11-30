import { useRouter } from 'expo-router';

import HubRegistration from '@/components/apply/HubRegistration';

// The hub registration form. Leaving it (or finishing it) goes back home, which shows where the registration stands.
export default function Apply() {
  const router = useRouter();
  const home = () => (router.canGoBack() ? router.back() : router.replace('/'));
  return <HubRegistration onExit={home} onDone={() => router.replace('/')} />;
}
