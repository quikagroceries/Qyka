import * as SecureStore from 'expo-secure-store';

// Staying signed in takes two tokens. The ACCESS token is short-lived (about 15 minutes) and lives in memory only. The REFRESH
// token trades itself for a fresh pair when the access token runs out; it is kept in the phone's secure storage so staying
// signed in survives closing the app. The server can end a session at any time (sign out, a suspension), after which the
// refresh no longer works and the app signs the person out.
const REFRESH_KEY = 'qyka.refresh';
const OLD_KEY = 'qyka.token'; // the single day-long token this app used before sessions existed

export type Tokens = { access_token: string; refresh_token?: string | null; expires_in?: number };

let access: string | null = null;
let refresh: string | null = null;

export const getToken = () => access;
export const getRefreshToken = () => refresh;
export const hasRefreshToken = () => !!refresh;

/** Reads the saved refresh token (call once on start). Returns whether there is one to try. */
export async function loadRefreshToken(): Promise<boolean> {
  try {
    refresh = await SecureStore.getItemAsync(REFRESH_KEY);
    // Anyone still holding the old token is simply signed out once: it can't be refreshed.
    await SecureStore.deleteItemAsync(OLD_KEY).catch(() => undefined);
  } catch {
    refresh = null;
  }
  return !!refresh;
}

/** Keeps a new pair of tokens: the access token in memory, the refresh token in secure storage. */
export async function setTokens(t: Tokens) {
  access = t.access_token;
  if (t.refresh_token) {
    refresh = t.refresh_token;
    try {
      await SecureStore.setItemAsync(REFRESH_KEY, t.refresh_token);
    } catch {
      // Still signed in for this session; it just won't survive closing the app.
    }
  }
}

export async function clearTokens() {
  access = null;
  refresh = null;
  try {
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  } catch {
    // Nothing saved to clear.
  }
}

/** Milliseconds until the access token expires (read from the token itself, unverified), or null if it can't be read. */
export function accessExpiresInMs(): number | null {
  if (!access) return null;
  try {
    const part = access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = typeof atob === 'function' ? atob(part + '='.repeat((4 - (part.length % 4)) % 4)) : null;
    const exp = json ? (JSON.parse(json) as { exp?: number }).exp : undefined;
    return exp ? exp * 1000 - Date.now() : null;
  } catch {
    return null;
  }
}

// Any request that the server refuses even after a refresh signs the person out in one place (the session registers its handler here).
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};
export const fireUnauthorized = () => onUnauthorized?.();
