import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { api, ApiError, refreshTokens, toUser } from '@/lib/api';
import { GUEST } from '@/lib/mock';
import { agentData } from '@/lib/agentData';
import { notificationStore } from '@/lib/notifications';
import { unregisterForPush } from '@/lib/push';
import { notice as showNotice } from '@/lib/dialog';
import { inboxStore } from '@/lib/inbox';
import { rider } from '@/lib/riderStore';
import { walletStore } from '@/lib/wallet';
import { agentOrderStore, orderStore } from '@/lib/orderStore';
import { clearTokens, hasRefreshToken, loadRefreshToken, setTokens, setUnauthorizedHandler, type Tokens } from '@/lib/token';
import { homeRoute, openApplication, type Home } from '@/lib/home';
import type { User } from '@/lib/types';

type Session = {
  user: User | null;
  /** False while the saved sign-in is being checked on start; the app shows its loading screen until then. */
  ready: boolean;
  /** A customer who skipped sign-in to write a list straight away (no account, no token). */
  guest: boolean;
  /**
   * Completes a sign-in with the tokens the server gave after the code was verified, and returns who signed in.
   * `apply` carries what they picked on the Welcome screen ("I shop the market"): it opens that application (as a draft)
   * before the app decides where to land, so they arrive on that dashboard instead of the customer home.
   */
  acceptTokens: (tokens: Tokens, options?: { apply?: 'agent' | 'rider' }) => Promise<User>;
  continueAsGuest: () => void;
  /** Ends the session. `to` is where the signed-out app lands: the role picker (default) or straight to the sign-in page. */
  signOut: (to?: 'welcome' | 'sign-in') => void;
  /** True from signing out until the next sign-in, so the app skips the intro. */
  justSignedOut: boolean;
  signedOutTo: 'welcome' | 'sign-in' | null;
  /** Where this person's app opens (their job, a locked dashboard for a job they applied for, or the customer app). */
  home: Home | null;
  /** Someone with a job application in progress chose to shop as a customer for now. */
  preferCustomer: boolean;
  setPreferCustomer: (v: boolean) => void;
  /** Switch between the customer view and the agent view. The server refuses while an order is live; the message is thrown. */
  switchRole: (role: 'customer' | 'agent') => Promise<void>;
  /** Asks the server who this person is now (roles, applications): after an approval, a suspension, a submitted form. */
  refreshUser: () => Promise<void>;
  /** Saves edits to the server: name, address and photo (a hosted link; null removes it). Email is not edited here: it is verified with a code (see EditProfileSheet). */
  updateUser: (patch: Partial<Pick<User, 'full_name' | 'default_delivery_address' | 'default_delivery_landmark' | 'default_delivery_latitude' | 'default_delivery_longitude' | 'avatar_url'>>) => Promise<void>;
};

const Ctx = createContext<Session | null>(null);

/** Everything held about the signed-in person, cleared whenever the person changes. */
function resetStores() {
  orderStore.reset();
  agentOrderStore.reset();
  agentData.reset();
  rider.reset();
  walletStore.reset();
  inboxStore.reset();
  notificationStore.reset();
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [signedOutTo, setSignedOutTo] = useState<'welcome' | 'sign-in' | null>(null);
  const [preferCustomer, setPreferCustomer] = useState(false);
  // The latest user for callbacks that outlive a render (the foreground and unauthorized handlers).
  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // `remote` tells the server to end this sign-in too. It is skipped when the server is the one who said it's over.
  const endSession = useCallback((to: 'welcome' | 'sign-in' | undefined, remote: boolean) => {
    if (remote && userRef.current && userRef.current.id !== GUEST.id) void api.logout().catch(() => undefined);
    // This phone stops getting their push notifications (needs no sign-in, so it can run alongside the logout).
    void unregisterForPush();
    void clearTokens();
    resetStores();
    setUser(null);
    setPreferCustomer(false);
    // Only an explicit 'sign-in' counts: onPress handlers pass an event object here.
    setSignedOutTo(to === 'sign-in' ? 'sign-in' : 'welcome');
  }, []);
  const signOut = useCallback((to?: 'welcome' | 'sign-in') => endSession(to, true), [endSession]);

  const acceptTokens = useCallback(async (tokens: Tokens, options?: { apply?: 'agent' | 'rider' }) => {
    resetStores();
    await setTokens(tokens);
    try {
      let notice = '';
      if (options?.apply) {
        // They picked agent or rider on the Welcome screen: open that application now, so landing is decided on the
        // server's word and there is no race with the screen changing underneath.
        try {
          await api.startApplication(options.apply);
        } catch (e) {
          const err = e as ApiError;
          // "Already an agent" is fine: they simply land in their agent app.
          if (!(err.status === 409 && /already (an agent|a rider)/i.test(err.message))) notice = err.message;
        }
      }
      const me = toUser(await api.me());
      setSignedOutTo(null);
      setPreferCustomer(false);
      setUser(me);
      if (notice) void showNotice("About your registration", notice);
      return me;
    } catch (e) {
      await clearTokens();
      throw e;
    }
  }, []);

  const refreshUser = useCallback(async () => {
    if (!userRef.current || userRef.current.id === GUEST.id) return;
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
    setUnauthorizedHandler(() => endSession(undefined, false));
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

  // Coming back to the app: pick up an approval, a suspension, or a sign-in that couldn't be restored while offline.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (userRef.current) void refreshUser();
      else if (hasRefreshToken()) void restore();
    });
    return () => sub.remove();
  }, [refreshUser, restore]);

  // While an application is being worked on or reviewed, look again every minute: that is how an approval arrives.
  const waiting = !!user && (!!openApplication(user, 'agent') || !!openApplication(user, 'rider'));
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void refreshUser(), 60000);
    return () => clearInterval(t);
  }, [waiting, refreshUser]);

  const continueAsGuest = useCallback(() => {
    setUser(GUEST);
    setSignedOutTo(null);
  }, []);

  const switchRole = useCallback(async (role: 'customer' | 'agent') => {
    // The server decides: it needs an active role to switch to, and refuses to leave the agent view while an order is live.
    setUser(toUser(await api.setActiveRole(role)));
  }, []);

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

  const home = useMemo(() => homeRoute(user, preferCustomer), [user, preferCustomer]);
  const value = useMemo(
    () => ({ user, ready, guest: user?.id === GUEST.id, acceptTokens, continueAsGuest, signOut, justSignedOut: signedOutTo !== null, signedOutTo, home, preferCustomer, setPreferCustomer, switchRole, refreshUser, updateUser }),
    [user, ready, acceptTokens, continueAsGuest, signOut, signedOutTo, home, preferCustomer, switchRole, refreshUser, updateUser],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession must be used inside SessionProvider');
  return s;
}
