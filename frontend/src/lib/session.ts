/**
 * The website's sign-in (customers, agents, riders, shopkeepers): persistent
 * (localStorage) and long-lived, kept alive by a refresh token.
 *
 * The admin portal is a separate app (admin/ in this repo) with its own
 * session; admin accounts are never signed in here.
 */
const TOKEN_KEY = "qyka_token";
// The access token lasts minutes; this keeps people signed in (see lib/api.ts).
const REFRESH_KEY = "qyka_refresh";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveToken(token: string): void {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(REFRESH_KEY);
  } catch {
    return null;
  }
}

export function saveRefreshToken(token: string | null | undefined): void {
  try {
    if (token) window.localStorage.setItem(REFRESH_KEY, token);
  } catch {
    /* storage unavailable */
  }
}

export function clearToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
  } catch {
    /* storage unavailable */
  }
}
