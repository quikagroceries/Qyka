import { useEffect, useSyncExternalStore } from 'react';

import { api } from '@/lib/api';
import { getToken } from '@/lib/token';
import type { Conversation } from '@/lib/types';

// The messages inbox from the server. There is no push yet, so a screen using it asks again every few seconds.

type Role = 'agent' | 'customer';
// `role` is whose inbox `items` belongs to: the agent app and the customer app each ask for their own.
type InboxState = { items: Conversation[]; loaded: boolean; error: string; role: Role | null };
let inbox: InboxState = { items: [], loaded: false, error: '', role: null };
const inboxListeners = new Set<() => void>();
const setInbox = (next: Partial<InboxState>) => {
  inbox = { ...inbox, ...next };
  inboxListeners.forEach((l) => l());
};
const subscribeInbox = (l: () => void) => {
  inboxListeners.add(l);
  return () => {
    inboxListeners.delete(l);
  };
};

export const inboxStore = {
  async refresh(role: Role) {
    if (!getToken()) return;
    try {
      const items = await api.getConversations(role);
      setInbox({ items, loaded: true, error: '', role });
    } catch (e) {
      setInbox({ loaded: true, error: (e as Error).message, role });
    }
  },
  /** A different person is signing in, or this one signed out. */
  reset() {
    setInbox({ items: [], loaded: false, error: '', role: null });
  },
};

/** The inbox: every order chat the person is on, newest first. Asked for again every few seconds while a screen uses it. */
export function useConversations(role: Role, ms = 8000) {
  const state = useSyncExternalStore(subscribeInbox, () => inbox);
  useEffect(() => {
    void inboxStore.refresh(role);
    const t = setInterval(() => void inboxStore.refresh(role), ms);
    return () => clearInterval(t);
  }, [role, ms]);
  // Another role's list may still be held from a moment ago: show nothing (loading) rather than their chats.
  const mine = state.role === role;
  return { items: mine ? state.items : [], loaded: mine && state.loaded, error: mine ? state.error : '', reload: () => inboxStore.refresh(role) };
}
