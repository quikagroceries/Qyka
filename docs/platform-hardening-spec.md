# Qyka: background jobs, sign-in sessions and production setup (implementation spec)

Status: approved direction, ready to build. Written 2026-11-27. Launch is about 2026-12-27. Hosting: **Render**.
Scope: backend (`backend/`), mobile app (`mobile/quika_mobile/`), web app (`frontend/`), and a new `render.yaml`.

You are implementing this end to end. Read the whole document first. Sections 1 to 3 are decisions, not suggestions. If the code contradicts this document, trust the code, stop, and note the discrepancy in your final report. Don't guess.

This is one of two specs. The other is `docs/auth-and-roles-spec.md` (roles as grants, applications, KYC). Both touch `create_access_token` and `get_current_user` in `app/core/security.py`. **Order:** build the roles spec's phase 1 first if it hasn't landed. If it hasn't, adapt the signatures here (`create_access_token(user, session_id)`) and note it in your report.

---

## 0. How to work

- Branch `feat/platform-hardening`, not `main`. Commit at the end of each phase with conventional messages (`feat: ...`, `fix: ...`).
- Each phase ends with `cd backend && pytest -q` green and `npx tsc --noEmit` clean in `mobile/quika_mobile` and `frontend`.
- Don't push, deploy, create Render services, or touch any hosted database or real third-party account. You write `render.yaml` and docs, and the user applies them.
- Match the existing style. Comments explain *why*, services stay small, and errors are `HTTPException` with human-readable `detail` strings that the apps show as they are.
- Tests run on SQLite and production on Postgres. Anything Postgres-specific (advisory locks, `FOR UPDATE SKIP LOCKED`) needs a SQLite-safe path in tests (section 10).

---

## 1. Background jobs

### 1.1 The problem

`app/payments/service.py::expire_stale_orders` cancels orders whose payment window has lapsed (`AWAITING_PAYMENT` and `payment_window_expires_at < now` → `CANCELLED_UNPAID`, and the customer is flagged `must_prepay` with `non_payment_count += 1`). Its docstring says to run it every minute. **Nothing does.** It only runs through the owner-only `POST /payments/expire-stale`. So in production unpaid orders never lapse, and any future timed work has nowhere to run.

### 1.2 A money bug this exposes (fix it in the same phase)

Once expiry actually runs, this sequence becomes real:
1. The customer starts a Paystack checkout at 11:58, and the window closes at 12:00.
2. The job runs at 12:00:30 and cancels the order, flagging the customer as a non-payer.
3. Paystack's webhook lands at 12:01. `confirm_payment` sees an illegal transition and **credits the money to the company float pool** ("Late payment on … order").

The customer paid, the order is dead, they're marked a non-payer and must prepay 100% next time, and they get no refund. Two fixes:

- **Before cancelling, check Paystack.** For each expiring order with a `Transaction` in `PENDING` status, call the existing Paystack verify path (see `verify_checkout` and `verify_deposit_checkout` in the same file, and reuse them; don't duplicate the HTTP call). If it succeeded, run `confirm_payment` and don't cancel. If it's still pending and the window closed less than `payment_grace_minutes` ago (new platform setting, default 15), skip it this run. Otherwise cancel.
- **A late payment on a cancelled order goes back to the customer.** In `confirm_payment`'s `IllegalTransition` branch, replace the pool credit with: credit the **customer's wallet** with `txn.amount` (use `wallet_service`), reverse the non-payment penalty this order caused (`non_payment_count -= 1`, floored at 0, and `must_prepay = False` if that leaves the count at 0), and notify both the customer ("Your payment of ₦X arrived after the order was cancelled. It's in your Qyka wallet.") and admins. Keep the ledger honest. Read `float_service` and `wallet_service` to see how the original deposit and float movements were recorded, so the books still balance. If you can't make them balance with certainty, stop and report instead of guessing.
- **Locking.** `expire_stale_orders` selects candidates with `FOR UPDATE SKIP LOCKED` and re-checks the status after locking. `confirm_payment`, `pay_from_wallet` and the deposit equivalents lock the order row (`FOR UPDATE`) before checking the status. That way a payment and an expiry can't both win.
- **Notify** the customer when their order is cancelled for non-payment. Use the existing notifications module and its `payment_due`-style kinds; check `app/notifications/policy.py` for the right kind or add one.

This changes money behaviour. List it first in your final report so the user knows.

### 1.3 The job runner

Use a **Render Background Worker**: the same Docker image as the API, start command `python -m app.jobs.worker`. Don't use Render Cron Jobs for minute-level work (each run cold-starts a container). Don't run jobs inside the web process either, since it may run on several instances and restarts during deploys.

New package `app/jobs/`:

```
app/jobs/__init__.py
app/jobs/registry.py   # JOBS: list[Job(name, every: timedelta, fn: async (db) -> int)]
app/jobs/runner.py     # run_job(name): one session, advisory lock, record the run
app/jobs/worker.py     # the loop: every 5 s, run each job whose next due time has passed
app/jobs/models.py     # JobRun table
```

Rules:
- **One runner per job at a time, even with two workers.** Inside the job's transaction, take `SELECT pg_try_advisory_xact_lock(<stable 64-bit hash of job name>)`. If you don't get it, skip silently. On SQLite (tests) the lock is a no-op.
- **Every job is idempotent and bounded.** Each run processes at most N rows (for example 500) so one run can't hold locks for long. If the cap is hit, the next tick picks up the rest.
- **Each run is recorded** in a new `job_runs` table: `id, job, started_at, finished_at, ok, processed, error (truncated to 2,000 characters)`. Keep 14 days, and the cleanup job (below) prunes older rows.
- **Failures are isolated.** An exception in one job rolls back that job's transaction, records `ok = false`, reports to Sentry (section 3), and the loop continues.
- **Graceful shutdown.** On SIGTERM (Render sends it on deploys), finish the current job and exit within 25 seconds.
- **Heartbeat.** After each loop, if `JOBS_HEARTBEAT_URL` is set, GET it with httpx at most once a minute. That's a dead-man's-switch with an uptime provider (section 3.6).
- The manual `POST /payments/expire-stale` stays, and it calls the same job function through `run_job`.
- **Admin view:** `GET /admin/jobs` (owner only) returns the last run of each job (name, finished_at, ok, processed, error). Add a small panel to the admin dashboard if there's a natural place for it (`frontend/src/screens/admin/`); otherwise only the endpoint.

### 1.4 Jobs to ship

| Job | Every | What it does |
|---|---|---|
| `expire_stale_orders` | 60 s | Section 1.2 |
| `prune_otp_codes` | 1 h | Delete `otp_codes` rows that were consumed or expired more than 24 h ago. **Check `auth/service.py` first:** the hourly request cap counts recent rows, so don't delete anything inside that window. |
| `prune_auth_sessions` | 1 h | Delete sessions (section 2) expired or revoked more than 30 days ago |
| `prune_job_runs` | 24 h | Delete `job_runs` older than 14 days |
| `prune_kyc_uploads` | 1 h | **Only if the roles spec has landed:** unconfirmed `kyc_uploads` older than 24 h. Delete the Cloudinary asset (Admin API), then the row. |

Then **audit for other timed obligations.** Grep for timestamps compared to `now` in reads that nothing writes back (`grep -rn "expires_at\|_deadline\|window" app`), state machines that wait on time (rider jobs claimed and never picked up, hub orders waiting, payouts in review), and docstrings that say "on a schedule" or "cron". **Don't implement them.** List each one in your final report with a suggested interval, and the user decides.

### 1.5 Tests (`tests/test_jobs.py`)

- `run_job` records a successful `JobRun`, and a raising job records `ok = false` with the error and doesn't stop the next job.
- Expiry: cancels a lapsed order, skips one inside the grace period that has a pending transaction, and confirms instead of cancelling when the mocked Paystack verify says success. Use the existing httpx mock seam in the payments module if there is one, or add one like `otp_delivery._transport`.
- Late payment after a cancel: the wallet is credited, the penalty reversed, the float pool **not** credited, and notifications are created.
- A payment and an expiry on the same order: the outcome is consistent (whichever goes second sees the new status). Simulate it sequentially, since SQLite won't run real concurrency.
- Each prune job deletes only what it should (boundary timestamps).
- The worker loop: one tick runs due jobs and skips not-due jobs (inject a fake clock).

---

## 2. Sign-in sessions (refresh tokens)

### 2.1 The problem

`create_access_token` issues one JWT that lasts 24 h (`access_token_expire_minutes = 1440`), with no refresh token and no server-side session. So:
- Agents and riders get logged out once a day, possibly mid-order.
- A stolen token works for up to 24 h. Signing out on the phone doesn't kill the token, and nobody can sign out other devices. (A suspension does work immediately, because `get_current_user` reloads the user on every request. Keep that.)

### 2.2 Design

**Two tokens, plus a session row.**
- **Access token:** a JWT that lasts **15 minutes**. Claims: `sub` (user id), `sid` (session id), `typ: "access"`, `exp`, `iat`. No role claim; authorization is server-side (see the roles spec).
- **Refresh token:** 32 random bytes, base64url, opaque (not a JWT). Only its **SHA-256 hash** is stored. It's rotated on every use.
- **Session (`auth_sessions` table):** one per sign-in on one device.

| column | type | notes |
|---|---|---|
| id | uuid pk | = `sid` |
| user_id | uuid, indexed | |
| family_id | uuid, indexed | all rotations of one sign-in share this |
| refresh_hash | str(64), unique, indexed | the hash of the *current* refresh token |
| previous_hash | str(64) null, indexed | the hash it replaced (for reuse detection) |
| created_at / last_used_at | timestamptz | |
| expires_at | timestamptz | sliding: `last_used_at + 60 days` |
| absolute_expires_at | timestamptz | `created_at + 180 days`. Never extended. |
| revoked_at / revoked_reason | null | `logout`, `logout_all`, `reuse_detected`, `suspended`, `admin` |
| device_label | str(120) null | from the client, e.g. "iPhone 13 · Qyka 1.2.0". No IP address (data minimisation). |
| client | str(10) | `mobile` or `web` |

One row per family, updated in place on rotation. That's simpler than a row per rotation, and `previous_hash` is enough for reuse detection.

**Endpoints** (`app/auth/routes.py`):

| Endpoint | Behaviour |
|---|---|
| `POST /auth/verify-otp` and `POST /auth/google` | Unchanged inputs. **Add** to the response `refresh_token`, `expires_in` (seconds) and `session_id`, keeping `access_token`. Body field `device_label` (optional) and header `X-Qyka-Client: mobile\|web`. For web, see 2.4. |
| `POST /auth/refresh` | Body `{refresh_token}` (mobile), or the cookie (web). Hash it and look it up. **Current hash match:** check it isn't revoked or expired (sliding and absolute), rotate (new token, set `previous_hash` to the old one, slide `expires_at`, update `last_used_at`), and return a new pair. **`previous_hash` match (reuse):** if rotated less than 30 s ago, return 401 `"Session refresh already in progress"` without revoking (that's a benign client race). Otherwise **revoke the whole session** (`reuse_detected`), log a warning (user id and session id only), and return 401. **No match:** 401. Also refuse if the user is suspended (403, as `get_current_user` does). Rate-limit to 30 refreshes per session per hour. |
| `POST /auth/logout` | Revokes the current session (from `sid`). Idempotent. |
| `POST /auth/logout-all` | Revokes all of the user's sessions, including the current one. |
| `GET /auth/sessions` | Lists the user's active sessions (`id, device_label, client, created_at, last_used_at, current: bool`). |
| `DELETE /auth/sessions/{id}` | Revokes one of the user's own sessions. 404 if it isn't theirs. |

**`get_current_user`:** after decoding, require `typ == "access"`, load the session by `sid` in the same query as the user (join or a second indexed lookup), and refuse with 401 if it's revoked or missing. That makes logout, logout-all and suspension take effect within one request, not after 15 minutes. `get_current_user_optional` does the same check and returns `None` on failure.

**Legacy tokens:** tokens issued before this change have no `sid`. Accept a token without a `sid` **only** if its `iat` (or `exp - 24h`) is before the deploy cut-off (`LEGACY_TOKEN_CUTOFF`, an ISO timestamp setting). They expire naturally within 24 h. Leave a `TODO(remove after <cutoff + 2 days>)` on that branch. Clients holding a legacy token get a 401 from `/auth/refresh` and sign in again. That's acceptable before launch.

**Suspension and roles:** when an admin suspends a user (`UserStatus.SUSPENDED`, in `app/admin/service.py`) revoke all their sessions with reason `suspended`. If the roles spec has landed, `roles.suspend` doesn't revoke sessions (the person may still use their customer side), since grant checks already block the role.

**Admins: unchanged.** Admins sign in with email and password, get a 1-hour access token, no refresh token and no session row. Their token lives in `sessionStorage` (`frontend/src/lib/session.ts`). Keep `typ: "access"` and allow a missing `sid` only for admin tokens (`create_access_token` knows it's minting for an admin). Tested.

**Secrets:** support rotating the signing key. The setting `jwt_secrets` holds a comma-separated list, and the first entry signs. Put a `kid` header in the token (first 8 hex characters of the SHA-256 of the key) and verify against the matching key. Keep the existing "refuse the default secret in production" check, applied to every key.

### 2.3 Mobile (`mobile/quika_mobile/src/lib/token.ts`, `api.ts`, `session.tsx`)

- `token.ts`: keep the access token **in memory only**, and the refresh token plus session id in SecureStore (`qyka.refresh`, `qyka.sid`). Delete the old `qyka.token` key on first run of the new version.
- `api.ts` `request()`:
  1. If the access token expires within 60 s (decode `exp`, no library needed: base64-decode the payload), refresh first.
  2. On a 401 from a request that carried a token, refresh **once** and retry the original request once. Only if the refresh fails, call `fireUnauthorized()`.
  3. Refreshes are **single-flight**: one shared in-flight promise, so the polling stores firing together cause one refresh, not ten.
  4. A network failure during a refresh is **not** a sign-out. Throw the usual "Can't reach Qyka" `ApiError` and keep the refresh token.
- `session.tsx`:
  - On start: if a refresh token exists, refresh, then `me()`. If the refresh returns 401, start signed out. On a network error, keep the user signed out but show the existing offline state; don't wipe the refresh token.
  - `acceptToken` takes the full verify response and saves both tokens.
  - `signOut()` calls `POST /auth/logout` (fire and forget, with a timeout) before clearing local state.
- `sign-in.tsx`: send `device_label`, built from `expo-device` (model name) and the app version from `expo-constants`. Add `expo-device` if it's missing, using `npx expo install`. Send the header `X-Qyka-Client: mobile`.
- Account screen (`src/components/AccountView.tsx`): add "Signed-in devices", which lists `GET /auth/sessions`, lets the user remove others and offers "Sign out everywhere". Keep it small, in the existing settings style.

### 2.4 Web customers (`frontend/`)

The customer web app currently keeps the token in `localStorage` (`qyka_token`).
- Change it to: **refresh token in an httpOnly cookie**, access token in memory.
- Cookie: `qyka_refresh`, `HttpOnly; Secure; SameSite=Lax; Path=/auth`, Max-Age matching the sliding expiry. Set it on verify, Google sign-in and refresh, and clear it on logout.
- This needs the API and the website to be **same-site** (for example `qyka.com.ng` and `api.qyka.com.ng`). `*.onrender.com` is a public suffix, so two `onrender.com` services are cross-site and the cookie won't be sent. Section 3.2 sets up the custom domains.
- Until custom domains exist (dev, previews), fall back to body tokens. If the client sends `X-Qyka-Client: web` **and** setting `web_refresh_cookie = false`, return the refresh token in the body, and the web stores it in `localStorage` as today. Production sets `web_refresh_cookie = true`.
- CORS: `allow_credentials=True` is already on. Confirm `allowed_origins` is an explicit list in production, never `*` (section 3.5).
- CSRF on `/auth/refresh` and `/auth/logout` with cookies: require the custom header `X-Qyka-Client: web`. A cross-site form can't set it, and a cross-origin script would need a CORS preflight the API refuses for unknown origins.
- `frontend/src/lib/api.ts`: the same single-flight refresh and retry-once logic as mobile, with `credentials: "include"` on the refresh and logout calls only.
- Admin realm: unchanged.

### 2.5 Tests (`tests/test_sessions.py`)

- Verify-otp returns both tokens, and the access token has `sid` and `typ`.
- Refresh rotates: the old refresh is refused afterwards, and the new one works.
- Reuse detection: presenting the old token after 30 s revokes the session and the current access token gets 401. Inside 30 s it gets 401 without revocation.
- Sliding and absolute expiry are enforced (fake clock).
- `logout`, `logout-all` and `DELETE /auth/sessions/{id}` take effect on the next request. Another user's session id gives 404.
- Suspending a user revokes their sessions.
- A legacy token without a `sid` before the cutoff works, and after the cutoff gets 401.
- An admin token without a `sid` works on admin routes, and a non-admin token without a `sid` (after the cutoff) is refused.
- Key rotation: a token signed with the old key still verifies while it's in the list, and stops after removal.
- Web cookie mode: the cookie is set with the right attributes, refresh works from the cookie, and a missing `X-Qyka-Client` header gives 403.
- The refresh rate limit.

---

## 3. Production setup on Render

### 3.1 Services (`render.yaml` Blueprint at the repo root)

| Service | Type | Notes |
|---|---|---|
| `qyka-api` | Web Service, Docker, `rootDir: backend` | `healthCheckPath: /health/ready`. `preDeployCommand: alembic upgrade head`. Start: the image's default CMD. |
| `qyka-worker` | Background Worker, same Docker image | `dockerCommand: python -m app.jobs.worker` |
| `qyka-web` | Web Service, Node, `rootDir: frontend` | `npm ci && npm run build`, `npm run start`. Check `frontend/package.json` for the real scripts and port handling. |
| `qyka-db` | Render Postgres 16 | A paid plan (the free one expires and has no backups). The plan is the user's choice: note it as an open item. |
| `qyka-backup` | Cron Job, daily 02:00 UTC | Section 3.4 |
| `qyka-staging-*` | The same set, suffixed `-staging`, with its own small DB | Paystack **test** keys, Termii off (codes returned as `dev_otp` the way local dev does, so set `ENVIRONMENT=staging` and make sure `dev_otp` is still never returned in `production`). Check every `environment == "production"` / `!= "production"` comparison in the code still behaves sensibly for `"staging"`, and list them in your report. |

- **Region:** Frankfurt, for every service and the DB in the same region (closest Render region to Nigeria). Note it as an open item for the user to confirm.
- **Env vars:** two environment groups, `qyka-prod` and `qyka-staging`. Every secret is `sync: false` in the Blueprint (the user fills it in the dashboard), and nothing secret is committed.
- **Branches:** `main` auto-deploys production. Staging deploys from a `staging` branch. Write that convention in the runbook; don't create the branch.

### 3.2 Domains

Custom domains are needed for the refresh cookie (2.4) and for a professional OTP and email sender. Put placeholders in `render.yaml` comments and the runbook, for example `qyka.com.ng` → `qyka-web` and `api.qyka.com.ng` → `qyka-api`. **The real domain is the user's decision.** Don't hard-code one anywhere except as an obvious placeholder. Update `allowed_origins`, the Paystack callback and webhook URLs, the Google OAuth origins and `EXPO_PUBLIC_API_URL` in the runbook checklist.

### 3.3 Migrations and deploys

- **Move migrations out of `entrypoint.sh`.** Today every container start runs `alembic upgrade head`, which means two API instances, or the API and the worker, race on the same migration. Make the `alembic upgrade head` line in `entrypoint.sh` conditional on `RUN_MIGRATIONS=1`, set that in `docker-compose.yml` for local dev, and let Render's `preDeployCommand` run them once per deploy in production. A failing migration fails the deploy, and the old version keeps serving.
- **Migrations must be backwards compatible from launch onward** (expand, deploy, contract). During a Render deploy the old version keeps serving until the new one is healthy, and **rolling back in Render doesn't roll back the database.** Write this rule at the top of `backend/alembic/README` (create it) and in the runbook. Before launch, a breaking migration (like the roles spec's `users.role` rename) is acceptable. Say so explicitly, so nobody copies that pattern after launch.
- **The database wait loop** in `entrypoint.sh` stays (it's harmless on Render and useful locally).
- **Uvicorn:** set `--workers` from `WEB_CONCURRENCY` (default 2) and add `--proxy-headers --forwarded-allow-ips='*'` (Render terminates TLS). Check the memory this fits in on the chosen plan, and leave a comment.
- **Database pool** (`app/core/database.py`): `pool_pre_ping=True`, `pool_recycle=1800`, and `pool_size` and `max_overflow` from settings (defaults 5 and 5). Comment the arithmetic: (API instances × uvicorn workers + worker) × (pool_size + max_overflow) must stay under the DB plan's connection limit, with room for the backup job and an admin `psql`.

### 3.4 Backups and restore

- Render's managed backups for paid Postgres plans are the first line. Check what the chosen plan includes (daily backups, retention, point-in-time recovery) and write it in the runbook. **Don't assume the numbers:** leave `TODO(check plan)` placeholders.
- A second, off-Render copy: the `qyka-backup` Cron Job runs `pg_dump --format=custom` against `DATABASE_URL`, then uploads it to S3-compatible storage (Cloudflare R2 or AWS S3, the user's choice; use env `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_KEY_ID`, `BACKUP_S3_SECRET`). The file is **encrypted** before upload with `age` or `gpg`, using a public key in env (`BACKUP_ENCRYPTION_PUBLIC_KEY`). The script is `backend/scripts/backup_db.sh`, built with a Dockerfile stage or a separate small Dockerfile that has `postgresql-client` matching Postgres 16. Keep 30 daily and 12 monthly backups (prune in the script, or with a bucket lifecycle rule documented in the runbook).
- Write the restore procedure in the runbook as step-by-step commands. The user must **do one restore drill into staging before launch**. Add it to the launch checklist (3.8).

### 3.5 Configuration safety (`app/core/config.py`)

Extend the existing fail-closed check (`_fail_closed_on_default_secret`) into `validate_production()`. When `environment == "production"`, refuse to start unless all of these hold:
- `jwt_secrets` is set, holds no default value, and each key is at least 32 bytes.
- `database_url` isn't the compose default.
- `paystack_secret_key` starts with `sk_live_`, `sms_api_key` is set, and `email_api_key` is set.
- `allowed_origins` is set, every entry is `https://`, and there's no `*` and no `localhost`.
- `docs_enabled` is false.
- If the roles spec has landed: `kyc_encryption_key` and the Cloudinary signing secret are set.

The error lists **every** missing item at once, not just the first. Staging requires the same minus the `sk_live_` check.

Also confirm that `app/dev/routes.py` isn't reachable in production. Its tag says "Not available in production", so find out how that's enforced (router mounted conditionally, or a per-route check), and add a test that every `/dev/*` route returns 404 when `environment == "production"`.

### 3.6 Health, errors, logs and alerts

**Health** (`app/main.py`):
- `GET /health`: unchanged, cheap, no DB (liveness).
- `GET /health/ready`: runs `SELECT 1` with a 2-second timeout, and checks that the Alembic revision in the DB equals the code's head. Returns 200 `{status: "ok", revision, git: RENDER_GIT_COMMIT}` or 503. This is Render's `healthCheckPath`. Don't include job staleness here: a stuck worker mustn't take the API out of rotation. That's what the heartbeat is for.

**Error tracking (Sentry):**
- Backend: `sentry-sdk[fastapi]`, initialised only if `SENTRY_DSN` is set. Set `environment`, `release = RENDER_GIT_COMMIT`, `send_default_pii=False` and `traces_sample_rate` from settings (default 0.1).
- Add a `before_send` scrubber that removes request bodies, the `Authorization` header, cookies, and anything matching a Nigerian phone number, an email or an 11-digit NIN from messages and extra fields. Test the scrubber directly.
- Worker: the same init, and every job failure is captured with the job name as a tag.
- Mobile: `@sentry/react-native` with the Expo config plugin (`npx expo install`), DSN from `EXPO_PUBLIC_SENTRY_DSN`, and the same scrubbing (`beforeSend`). Don't attach screenshots or view hierarchy (customer addresses and lists are on screen).
- Web: `@sentry/nextjs` with DSN from `NEXT_PUBLIC_SENTRY_DSN`. Leave session replay off.
- No DSN means everything is a no-op. Tests and local dev need nothing.

**Structured logs:**
- New `app/core/logging.py`: JSON lines to stdout (Render collects stdout). Fields: `ts, level, logger, msg, request_id, user_id, path, method, status, duration_ms`. Plain human-readable format when `environment == "development"`.
- A request middleware generates or propagates `X-Request-ID`, puts it in a contextvar for the logger, returns it in the response header, and logs one line per request (skip `/health*`).
- **Never log** request or response bodies, phone numbers, emails, OTP codes, tokens or NINs. Grep the existing `logger.` calls (there are only a couple) and the OTP delivery module to confirm none do.
- Set the Sentry tag `request_id` too, so a user's error report ties to a log line.

**Alerts (external, written in the runbook, nothing to code beyond the URLs):**
- An uptime monitor (for example Better Stack or UptimeRobot, the user's choice) on `https://api.<domain>/health/ready` every minute, alerting by SMS or call and email.
- A heartbeat monitor that expects the worker's `JOBS_HEARTBEAT_URL` ping every 2 minutes, alerting when it's missed.
- Sentry alert rules: a new issue in production, and an error rate above a threshold.
- Paystack webhook failures show up in the Paystack dashboard. The runbook says where to look.

### 3.7 Mobile release configuration

- `eas.json` with `development`, `preview` (staging API) and `production` profiles, each setting `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SENTRY_DSN` and `EXPO_PUBLIC_CLOUDINARY_*`. Check whether `eas.json` already exists and extend it if so.
- Make sure no `__DEV__`-only shortcut ships in a production build (dev OTP prefill, dev wallet top-up). They're already `__DEV__`-gated. Just confirm and list them.
- Build and submit commands go in the runbook. Don't run them.

### 3.8 The runbook (`docs/runbook.md`)

Write it for the user, who isn't a DevOps specialist. It covers:
1. **The services,** with a one-line purpose for each, and where to find logs, metrics and the shell in the Render dashboard.
2. **First-time setup,** in order: create the Blueprint, fill in the env groups (a table of every variable: what it's for, where to get it, prod and staging values), attach domains and DNS, the Paystack webhook URL, Google OAuth origins, and the Termii sender ID (**request this immediately, because approval takes days**).
3. **Deploying:** a merge to `main`. What `preDeployCommand` does. How to tell whether a deploy failed.
4. **Rolling back:** Render's "Rollback" button, and **why it doesn't undo migrations** and what to do then.
5. **Restoring the database:** from Render's backups and from the off-site dump, step by step.
6. **Rotating secrets:** JWT (using the key list), Paystack, Termii, Cloudinary, and the KYC key (`MultiFernet` re-encrypt, if the roles spec has landed).
7. **Incidents:** "the API is down", "codes aren't arriving", "payments aren't confirming", "the jobs stopped" (check `GET /admin/jobs`, the heartbeat, the worker logs).
8. **Launch checklist:** every item from this spec that the user must do by hand, as checkboxes, including the restore drill, a real ₦100 live Paystack payment with refund, a real OTP to a phone on each of MTN, Airtel, Glo and 9mobile, one full order end to end on staging, and alerts tested by stopping the worker on staging.

### 3.9 Tests

- `validate_production()` lists every missing item and passes with a complete fake production config.
- `/health/ready` returns 200 normally, and 503 when the DB call raises or the revision mismatches (monkeypatched).
- `/dev/*` routes are unreachable in production.
- The log scrubber and the Sentry `before_send` scrubber remove phones, emails, NINs and tokens.
- The request-ID middleware echoes an incoming ID, generates one when missing, and puts it in the log record.

---

## 4. Out of scope

- Push notifications (separate project) and anything about how polling works.
- Redis or any new datastore. Advisory locks and DB-backed rate limits are enough at launch.
- Autoscaling. One API instance, one worker. The runbook says how to scale up by hand.
- Changing the admin sign-in model.
- The roles and applications work (the other spec).

---

## 5. Phases

1. **Jobs core and the expiry money fix** (sections 1.2 to 1.5). Commit.
2. **Sessions on the backend** (2.2, 2.5). Commit.
3. **Sessions on mobile** (2.3). Commit.
4. **Sessions on the web** (2.4). Commit.
5. **Production config:** `validate_production`, health, logging, Sentry (backend), the DB pool, the entrypoint change, `/dev` lock-down (3.3, 3.5, 3.6, 3.9). Commit.
6. **Sentry on mobile and web, and `eas.json`** (3.6, 3.7). Commit.
7. **`render.yaml`, the backup script, `alembic/README`, `docs/runbook.md`** (3.1 to 3.4, 3.8). Commit.

---

## 6. Gotchas

- **Advisory locks and `SKIP LOCKED` on SQLite:** wrap them in a helper (`app/core/locks.py`) that checks `db.bind.dialect.name` and does nothing on SQLite. Say in a comment that concurrency is only truly tested on Postgres, and suggest the user runs the `concurrency_check.py` script at the repo root against staging (read it first to see what it does).
- **Naive datetimes on SQLite:** use the `_aware` pattern (see `app/admin/service.py`) everywhere you compare expiry times.
- **The `payments` service imports `User` inside a function** (`expire_stale_orders`), probably to avoid a circular import. Keep that pattern rather than restructuring imports.
- **Platform settings** (`app/platform_settings/registry.py`) is where tunables like `payment_grace_minutes` live, so owners can change them without a deploy. Use it, not env vars, for business timings. Env vars are only for infrastructure and secrets.
- **Mobile polling stores** fire many requests at once on app foreground. That's exactly the single-flight refresh case, so test it manually by backgrounding the app for more than 15 minutes and reopening it.
- **The `X-Qyka-Client` header** must be in the CORS allowed headers. It currently allows `*`, so check it still works with `allow_credentials=True` (browsers reject a wildcard with credentials for some headers). If needed, list the headers explicitly.
- **Render's `preDeployCommand`** runs in the new image with the service's env vars, but before traffic switches. It's unavailable on some plans. Check the current Render docs, and note it in your report if the chosen plan doesn't support it (the fallback is a one-off job before each deploy).

---

## 7. Final report

- What was built, by phase, with commit hashes.
- **The money-behaviour change in 1.2, first and plainly:** what used to happen to late payments, what happens now, and how the ledger entries look.
- Test counts and `tsc` output for both apps, pasted.
- The timed-obligation audit list from 1.4.
- Every `environment == "production"` comparison and how it behaves for `"staging"`.
- What the user must do by hand: point to the runbook's launch checklist.
- Open items: domain, Render plans, region, backup storage provider, uptime provider.
- Anything in this spec that turned out wrong against the code, and what you did.
