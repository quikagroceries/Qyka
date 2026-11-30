# Qyka Admin

The admin portal, a Next.js 15 (App Router) app of its own, split out of `frontend/`.
Admins only: there is no customer, agent or rider UI here.

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Runs at [http://localhost:3004](http://localhost:3004). Point `NEXT_PUBLIC_API_BASE_URL` at the FastAPI
backend (default `http://localhost:8000`); the backend's `ALLOWED_ORIGINS` must include `http://localhost:3004`.

## How it works

- Pages live under `/admin/*`. Sign-in is the hidden 64-character path in `src/app/`; the bare `/` is a
  blank holding page, so a signed-out visitor is never shown where the sign-in lives.
- The session is per-tab (`sessionStorage`), with no refresh token; the backend ends it after an hour
  and the portal signs itself out after 30 minutes idle. See `src/lib/session.ts`.
- `src/components/ui`, `src/lib/api.ts` and a few other shared files are copies of the ones in
  `frontend/`. The two apps no longer share code, so a change to one doesn't reach the other.

## Deploying

The `qyka-admin` (and `qyka-staging-admin`) service in `render.yaml`. See `docs/runbook.md`.
