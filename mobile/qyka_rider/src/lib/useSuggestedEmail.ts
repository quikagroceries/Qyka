import { useEffect, useState } from 'react';

import { api } from '@/lib/api';
import type { User } from '@/lib/types';

/**
 * The email the person gave on a registration form, while their account has no verified email of its own. It is only a
 * suggestion: nothing is attached to the account until they confirm it with a code. Returns '' when there is none.
 */
export function useSuggestedEmail(user: User | null | undefined): string {
  const [suggested, setSuggested] = useState('');
  const applications = user?.applications;
  const hasEmail = !!user?.email;
  useEffect(() => {
    if (hasEmail || !applications?.length) return;
    let alive = true;
    (async () => {
      for (const a of applications) {
        try {
          const form = await api.getApplicationForm(a.id);
          if (form.email) {
            if (alive) setSuggested(form.email);
            return;
          }
        } catch {
          /* an application with no saved form yet: try the next */
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [hasEmail, applications]);
  return hasEmail ? '' : suggested;
}
