import { useEffect, useState } from 'react';

import { api, type ServerMarket } from '@/lib/api';

let marketsCache: ServerMarket[] | null = null;

/** The markets Qyka works in (open ones only), for the registration's "where is your stall" choice. Fetched once per launch. */
export function useMarkets(): { markets: ServerMarket[]; loading: boolean; error: string; retry: () => void } {
  const [markets, setMarkets] = useState<ServerMarket[]>(marketsCache ?? []);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (marketsCache && tick === 0) return;
    let alive = true;
    api.getMarkets()
      .then((m) => {
        marketsCache = m.filter((x) => x.is_active);
        if (alive) setMarkets(marketsCache);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [tick]);
  return {
    markets,
    loading: markets.length === 0 && !error,
    error,
    retry: () => {
      setError('');
      setTick((t) => t + 1);
    },
  };
}
