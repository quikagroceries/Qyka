/**
 * Items picked on the Prices screen, waiting to go onto the shopping list on the Order screen. The Prices screen adds;
 * the Order screen takes them (once each) and puts them on the list. Lives in memory only.
 */
export type DraftLine = { item: string; price: number | null };

let pending: DraftLine[] = [];
const listeners = new Set<() => void>();

export const listDraft = {
  add(line: DraftLine) {
    pending = [...pending, line];
    listeners.forEach((l) => l());
  },
  /** Everything waiting, removed from the queue. */
  take(): DraftLine[] {
    const out = pending;
    pending = [];
    return out;
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
