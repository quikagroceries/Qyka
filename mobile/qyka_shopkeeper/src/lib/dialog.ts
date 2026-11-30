import { useSyncExternalStore } from 'react';

/**
 * In-app dialogs, in the app's own style instead of the phone's system alert box. Callable from anywhere (screens, helpers,
 * providers): `await notice(...)` for "OK" messages, `await confirmDialog(...)` for a yes/no that resolves to true or false.
 * A single DialogHost (mounted once in the root layout) shows them one at a time.
 */
export type Dialog = {
  id: number;
  title: string;
  message?: string;
  /** Present for a yes/no question. */
  confirm?: { label: string; danger?: boolean };
  /** The label of the safe choice (or the single button of a plain notice). */
  dismissLabel: string;
  resolve: (confirmed: boolean) => void;
};

let queue: Dialog[] = [];
let next = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(d: Omit<Dialog, 'id' | 'resolve'>): Promise<boolean> {
  return new Promise((resolve) => {
    queue = [...queue, { ...d, id: next++, resolve }];
    emit();
  });
}

/** A message with one button. Resolves when it is dismissed. */
export async function notice(title: string, message?: string, buttonLabel = 'OK'): Promise<void> {
  await push({ title, message, dismissLabel: buttonLabel });
}

/** A yes/no question. Resolves true only if they choose the confirm button; backing out or tapping outside is a no. */
export function confirmDialog(opts: { title: string; message?: string; confirmLabel: string; cancelLabel?: string; danger?: boolean }): Promise<boolean> {
  return push({ title: opts.title, message: opts.message, confirm: { label: opts.confirmLabel, danger: opts.danger }, dismissLabel: opts.cancelLabel ?? 'Cancel' });
}

/** Called by the host when the person answers. */
export function answerDialog(id: number, confirmed: boolean) {
  const d = queue.find((x) => x.id === id);
  if (!d) return;
  queue = queue.filter((x) => x.id !== id);
  emit();
  d.resolve(confirmed);
}

export function useCurrentDialog(): Dialog | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => queue[0] ?? null,
    () => null,
  );
}
