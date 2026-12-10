"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";

export type WaitlistStats = { total: number; cities: { city: string; count: number }[] };

// One fetch per page load, shared by every component that shows the numbers
// (hero counter, waitlist section). `refreshWaitlistStats` re-fetches after a
// sign-up so the counter visibly ticks up for the person who just joined.
let cached: WaitlistStats | null = null;
let inflight: Promise<void> | null = null;
const listeners = new Set<(s: WaitlistStats) => void>();

function load(force = false) {
  if (inflight && !force) return inflight;
  inflight = api
    .getWaitlistStats()
    .then((s) => {
      if (s && typeof s.total === "number") {
        cached = s;
        listeners.forEach((fn) => fn(s));
      }
    })
    .catch(() => {
      /* the counter is a nice-to-have: hide it rather than show an error */
    });
  return inflight;
}

export function refreshWaitlistStats() {
  return load(true);
}

/** The public waitlist numbers, or null until they've loaded (or if the server can't be reached). */
export function useWaitlistStats(): WaitlistStats | null {
  const [stats, setStats] = useState<WaitlistStats | null>(cached);
  useEffect(() => {
    listeners.add(setStats);
    if (!cached) load();
    return () => {
      listeners.delete(setStats);
    };
  }, []);
  return stats;
}
