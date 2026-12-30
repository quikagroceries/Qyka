"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { onSite, type Market } from "@/lib/markets";

/** Client hook: the markets the website shows, fetched once per page load and shared. */
let cached: Promise<Market[]> | null = null;
export function useMarkets(): Market[] | null {
  const [markets, setMarkets] = useState<Market[] | null>(null);
  useEffect(() => {
    let alive = true;
    cached = cached || api.getMarkets().then((all: Market[]) => all.filter(onSite)).catch((e: unknown) => {
      cached = null; // let the next mount retry
      throw e;
    });
    cached.then((m) => alive && setMarkets(m)).catch(() => alive && setMarkets([]));
    return () => {
      alive = false;
    };
  }, []);
  return markets;
}
