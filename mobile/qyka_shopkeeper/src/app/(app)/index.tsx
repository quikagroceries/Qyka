import { Redirect } from 'expo-router';

import AppLoading from '@/components/AppLoading';
import ApplicationStatus from '@/components/apply/ApplicationStatus';
import { useSession } from '@/lib/session';

// Sends a shopkeeper to their hub (the setup checklist first, if it isn't set up yet). Everyone else here has applied, or
// is about to apply, to run one: they see where that stands.
export default function Home() {
  const { user, home } = useSession();
  if (!user) return <AppLoading />;
  if (home)
    return (
      <>
        <AppLoading />
        <Redirect href={home} />
      </>
    );
  return <ApplicationStatus />;
}
