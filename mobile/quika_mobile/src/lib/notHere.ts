import { useEffect, useState } from 'react';

/** Quick reasons an agent can give for "not here" (they can also type their own). */
export const NOT_HERE_REASONS = ['Sold out', 'Poor quality', 'Too expensive', 'Stall closed'];

/** The current time, refreshed every `everyMs`, for countdowns. */
export function useNow(everyMs = 15000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [everyMs]);
  return now;
}

/** "8 min left", "under a minute left", or '' once it has passed (the server then leaves the item out). */
export function timeLeft(answerBy: string | null | undefined, now: number): string {
  if (!answerBy) return '';
  const ms = new Date(answerBy).getTime() - now;
  if (ms <= 0) return '';
  const mins = Math.ceil(ms / 60000);
  return mins <= 1 ? 'under a minute left' : `${mins} min left`;
}
