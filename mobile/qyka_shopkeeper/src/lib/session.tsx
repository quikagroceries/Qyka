import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { api, refreshTokens, toUser } from '@/lib/api';
import { hub } from '@/lib/hubStore';
import { notificationStore } from '@/lib/notifications';
import { unregisterForPush } from '@/lib/push';
import { inboxStore } from '@/lib/inbox';
import { walletStore } from '@/lib/wallet';
import { clearTokens, hasRefreshToken, loadRefreshToken, setTokens, setUnauthorizedHandler, type Tokens } from '@/lib/token';
import { homeRoute, type Home } from '@/lib/home';
import type { User } from '@/lib/types';

type Session = {
  user: User | null;
  /** False while the saved sign-in is being checked on start; the app shows its loading screen until then. */
  ready: boolean;
  /** Completes a sign-in with the tokens the server gave after the code was verified, and returns who signed in. */
  acceptTokens: (tokens: Tokens) => Promise<User>;
  /** Ends the session; the signed-out app shows the sign-in page. */
  signOut: () => void;
  /** The hub dashboard for a shopkeeper; null for anyone else (this app is only for hubs). */
  home: Home | null;
  /** Asks the server who this person is now (roles): after a hub is paused or restored. */
  refreshUser: () => Promise<void>;
  /** Saves edits to the server: name and photo (a hosted link; null removes it). Email is verified with a code (see EditProfileSheet). */
  updateUser: (patch: Partial<Pick<User, 'full_name' | 'default_delivery_address' | 'default_delivery_landmark' | 'default_delivery_latitude' | 'default_delivery_longitude' | 'avatar_url'>>) => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

/** Everything held about the signed-in person, cleared whenever the person changes. */
function resetStores() {
  hub.reset();
  walletStore.reset();
  inboxStore.reset();
  notificationStore.reset();
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  // The latest user for callbacks that outlive a render (the foreground and unauthorized handlers).
  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // `remote` tells the server to end this sign-in too. It is skipped when the server is the one who said it's over.
  const endSession = useCallback((remote: boolean) => {
    if (remote && userRef.current) void api.logout().catch(() => undefined);
    // This phone stops getting their push notifications (needs no sign-in, so it can run alongside the logout).
    void unregisterForPush();
    void clearTokens();
    resetStores();
    setUser(null);
  }, []);
  const signOut = useCallback(() => endSession(true), [endSession]);

  const acceptTokens = useCallback(async (tokens: Tokens) => {
    resetStores();
    await setTokens(tokens);
    try {
      const me = toUser(await api.me());
      setUser(me);
      return me;
    } catch (e) {
      await clearTokens();
      throw e;
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!userRef.current) return;
    try {
      setUser(toUser(await api.me()));
    } catch {
      // Offline or a hiccup: keep showing what we have. A real sign-out arrives through the unauthorized handler.
    }
  }, []);

  // On start: if there's a saved sign-in, trade it for a fresh pair of tokens and ask who it is. A refresh token the server
  // no longer accepts (signed out elsewhere, suspended) starts the app signed out; no signal does too, but the saved
  // sign-in is kept so it comes back when the connection does.
  const restore = useCallback(async (): Promise<boolean> => {
    if (!hasRefreshToken() && !(await loadRefreshToken())) return false;
    try {
      if (!(await refreshTokens())) return false;
      setUser(toUser(await api.me()));
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => endSession(false));
    let alive = true;
    (async () => {
      await restore();
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
      setUnauthorizedHandler(null);
    };
  }, [endSession, restore]);

  // Coming back to the app: pick up a pause or a restore, or a sign-in that couldn't be restored while offline.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (userRef.current) void refreshUser();
      else if (hasRefreshToken()) void restore();
    });
    return () => sub.remove();
  }, [refreshUser, restore]);

  const updateUser = useCallback(async (patch: Partial<Pick<User, 'full_name' | 'default_delivery_address' | 'default_delivery_landmark' | 'default_delivery_latitude' | 'default_delivery_longitude' | 'avatar_url'>>) => {
    const server: Parameters<typeof api.updateProfile>[0] = {};
    if (patch.full_name) server.full_name = patch.full_name;
    if ('default_delivery_address' in patch) {
      server.default_delivery_address = patch.default_delivery_address ?? null;
      server.default_delivery_landmark = patch.default_delivery_landmark ?? null;
      server.default_delivery_latitude = patch.default_delivery_latitude ?? null;
      server.default_delivery_longitude = patch.default_delivery_longitude ?? null;
    }
    if ('avatar_url' in patch) server.avatar_url = patch.avatar_url ?? null;
    if (Object.keys(server).length === 0) return;
    // Whatever the server says is what the app shows from now on: nothing is kept only on this phone.
    const saved = toUser(await api.updateProfile(server));
    setUser((cur) => (cur ? { ...cur, full_name: saved.full_name, default_delivery_address: saved.default_delivery_address, default_delivery_landmark: saved.default_delivery_landmark, default_delivery_latitude: saved.default_delivery_latitude, default_delivery_longitude: saved.default_delivery_longitude, avatar_url: saved.avatar_url } : cur));
  }, []);

  const home = useMemo(() => homeRoute(user), [user]);
  const value = useMemo(
    () => ({ user, ready, acceptTokens, signOut, home, refreshUser, updateUser }),
    [user, ready, acceptTokens, signOut, home, refreshUser, updateUser],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}
