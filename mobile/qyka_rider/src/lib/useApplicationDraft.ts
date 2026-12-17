import { useCallback, useEffect, useRef, useState } from 'react';

import { api, ApiError, type ServerForm } from '@/lib/api';
import { useSession } from '@/lib/session';

export type SaveState = 'idle' | 'saving' | 'saved' | 'offline';

/**
 * An agent or rider registration kept on the server. Opening it starts the application as a draft (or picks up the one
 * already open, on this phone or another), loads whatever was saved, and from then on saves the whole form shortly after
 * each change - so closing the app, losing signal or switching phones never loses progress.
 */
export function useApplicationDraft(kind: 'agent' | 'rider') {
  const { refreshUser } = useSession();
  // 'sent' = already with our team (or finished): it can't be edited any more.
  const [status, setStatus] = useState<'loading' | 'ready' | 'sent' | 'error'>('loading');
  const [error, setError] = useState('');
  const [initial, setInitial] = useState<ServerForm | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const id = useRef<string | null>(null);
  const waiting = useRef<ServerForm | null>(null); // the latest form not yet on the server
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inflight = useRef<Promise<void>>(Promise.resolve());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    (async () => {
      try {
        const app = await api.startApplication(kind);
        id.current = app.id;
        if (app.status !== 'draft' && app.status !== 'changes_requested') {
          if (alive.current) setStatus('sent');
          return;
        }
        const form = await api.getApplicationForm(app.id);
        if (!alive.current) return;
        setInitial(form);
        setStatus('ready');
      } catch (e) {
        if (!alive.current) return;
        setError((e as Error).message);
        setStatus('error');
      }
    })();
    return () => {
      alive.current = false;
    };
  }, [kind]);

  // Sends the newest unsaved form. Saves run one after another, so an older form can never land after a newer one.
  const push = useCallback((): Promise<void> => {
    inflight.current = inflight.current.then(async () => {
      const form = waiting.current;
      if (!form || !id.current) return;
      waiting.current = null;
      if (alive.current) setSaveState('saving');
      try {
        await api.saveApplicationForm(id.current, form);
        if (alive.current) setSaveState(waiting.current ? 'saving' : 'saved');
      } catch (e) {
        // Keep it to try again with the next change (a refused form stays refused, so don't loop on it).
        if (!waiting.current && (e as ApiError).status === 0) waiting.current = form;
        if (alive.current) setSaveState('offline');
        throw e;
      }
    });
    // A failed save is reported through saveState; swallow it here so the chain keeps working.
    const done = inflight.current;
    inflight.current = inflight.current.catch(() => undefined);
    return done;
  }, []);

  /** Call on every change: the form is saved a moment after the person stops typing. */
  const save = useCallback(
    (form: ServerForm) => {
      waiting.current = form;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void push().catch(() => undefined), 800);
    },
    [push],
  );

  /** Saves right now (when changing step, or before sending in). Throws if it can't be saved. */
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    await push();
  }, [push]);

  // Leaving the screen: send what's left rather than lose it. Then, once it has landed, ask the server again where the
  // application stands: the "things to fix" lists elsewhere only count the parts that still haven't changed.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (waiting.current) void push().catch(() => undefined);
      void inflight.current.then(() => refreshUser()).catch(() => undefined);
    },
    [push, refreshUser],
  );

  /** Sends the registration in for review. Throws an ApiError whose `fields` say what to fix (keyed by the server's field names). */
  const submit = useCallback(async () => {
    await flush();
    if (!id.current) throw new ApiError(0, 'Something went wrong. Please try again.');
    await api.submitApplication(id.current);
    await refreshUser(); // the app now knows it's waiting for review
  }, [flush, refreshUser]);

  return { status, error, initial, saveState, save, flush, submit };
}
