# Qyka runbook: running it on Render

Written for the person who owns Qyka, not for a DevOps specialist. Every step says what to click or type and why. Where something is a decision only you can make (your domain, which plan to pay for), it says so.

**If you only read one section, read [Launch checklist](#8-launch-checklist).**

---

## 1. What runs where

| Piece | What it is | Where it runs |
|---|---|---|
| **qyka** (the API) | The server the phone app talks to (orders, sign-in, payments...). Its address is `https://qyka.onrender.com` | Render, Docker, from `backend/` |
| **qyka-worker** | The clock: cancels orders whose payment window closed, clears old sign-in codes and sessions. **Without it, unpaid orders never lapse.** | Render Background Worker, same code as the API |
| **qyka-web** | The **marketing website**. Customers, agents and riders use the **phone app**, not the website | Render, Node, from `frontend/` |
| **qyka-admin** | The **admin dashboard** (where you review and approve agents and riders), a separate site on its own address | Render, Node, from `admin/` |
| **qyka-db** | The database. Everything is in here | Render Postgres 16 |
| **qyka-backup** | A nightly encrypted copy of the database, stored *outside* Render | Render Cron Job |
| **staging copy** | `qyka-staging` (the staging API), `qyka-staging-worker`, `qyka-staging-web`, `qyka-staging-admin`, `qyka-staging-db`: a practice copy on test keys and fake money | Render, deploys from the `staging` branch |

Outside Render: **Paystack** (payments), **Termii** (SMS codes), **Resend** (email), **Cloudinary** (photos), **Sentry** (error reports), **Google** (sign-in, maps), **LiveKit** (calls), and an **uptime monitor** and a **backup bucket** you choose below.

Everything is in the Frankfurt region (Render's closest to Nigeria).

The whole setup is described in [`render.yaml`](../render.yaml). It has been checked against Render's published schema; only Render can confirm it accepts it, and if it doesn't it names the line.

---

## 2. First-time setup

Do these in order. Steps marked **(start now)** take days to be approved, so request them first.

### 2.1 Things to request today
1. **Termii sender ID (start now).** Nigerian networks only deliver SMS from approved sender names, and approval takes days. Request your name in the Termii dashboard (you chose "OE Alert"; a name people recognise, like "Qyka", gets more trust). Without it, sign-in codes may not arrive.
2. **Paystack live account (start now).** Complete business verification so you can get `sk_live_...` keys. Test keys (`sk_test_...`) never move real money.
3. **Your addresses.** The **API** stays on Render's own address, `https://qyka.onrender.com`: no domain needed for it (the phone app doesn't care). The **website** is `quikagroceries.com` today and moves to `qykagroceries.com` soon: both point at `qyka-web` (step 2.7). Because the API and the website are on different sites, no browser cookies are involved anywhere, which is fine: only the phone app signs people in.

### 2.2 Make the secrets only you can make
On your own computer (never paste these into chat or commit them):

- **`KYC_ENCRYPTION_KEY`**, which locks every saved registration form.
  ```
  python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
  ```
  Make **one for production and a different one for staging.** **Keep a copy somewhere safe (a password manager).** If this key is lost, every saved application form becomes unreadable, forever.
- **The backup key pair.** Install [`age`](https://github.com/FiloSottile/age) and run `age-keygen -o qyka-backup.key`. It prints a *public* key (`age1...`): that goes into Render. The file `qyka-backup.key` is the *private* key: **it must never be on Render.** Keep copies in two safe places (password manager plus an offline copy). Anyone with this file and a backup can read your database; without it, backups are useless.

### 2.3 The backup bucket
Backups go to storage that isn't Render, so a Render problem can't take your data with it. Cloudflare R2 is simple and cheap: create a bucket (say `qyka-backups`), then an API token with read and write on that bucket. Note the **endpoint** (`https://<account>.r2.cloudflarestorage.com`), **bucket**, **key id** and **secret**. (AWS S3 works too: leave the endpoint empty.)

### 2.4 Uptime and heartbeat monitors
Use any uptime service (Better Stack and UptimeRobot both have free plans). Create:
1. **An HTTP monitor** on `https://qyka.onrender.com/health/ready`, every minute, alerting you by SMS or call *and* email.
2. **A heartbeat monitor "worker"** that expects a ping every 2 minutes. Copy its URL: it becomes `JOBS_HEARTBEAT_URL`.
3. **A heartbeat monitor "backup"** that expects a ping every 26 hours. Its URL becomes `BACKUP_HEARTBEAT_URL`.

Heartbeats alert you when something *stops*: a worker that crashed or a backup that silently quit can't tell you itself.

### 2.5 Sentry (optional but strongly recommended)
Create a Sentry project (Python/FastAPI) and copy its DSN into `SENTRY_DSN`. Personal data (phone numbers, emails, ID numbers, tokens) is stripped before anything is sent. In Sentry, add an alert for "a new issue appears in production".

### 2.6 Create the stack on Render
1. In GitHub, create a branch called **`staging`** from `main` (staging deploys from it).
2. Render dashboard → **New → Blueprint** → choose this repository.
3. Render lists everything in `render.yaml` and **asks for each secret** (the `sync: false` ones). Fill them in from the table in [section 3](#3-every-setting-what-it-is-and-where-it-comes-from). `JWT_SECRET` is generated for you.
4. **Before confirming, check you don't already have a service called `qyka` in Render.** The API is named `qyka` so that its address is `https://qyka.onrender.com` (your earlier notes mention that address, so one may exist from before). If it does, rename or delete the old one first; a Render address can belong to only one service, and the blueprint would clash with it. If you'd rather not touch it, rename the API in `render.yaml` (for example `qyka-api`) and use `https://qyka-api.onrender.com` everywhere this guide says `qyka.onrender.com`.
5. Confirm. Render builds the database, API, worker, website, admin portal and backup job, for production and staging.
6. Watch the first deploy of each service. The API runs `alembic upgrade head` (the migrations) once, then switches over only when `/health/ready` says ok.

### 2.7 Point your website domain at it
In `qyka-admin` → **Settings → Custom Domains**, add the admin portal's address (for example `admin.qykagroceries.com`), or use its Render address `qyka-admin.onrender.com`. Set its `NEXT_PUBLIC_API_BASE_URL` to `https://qyka.onrender.com`. Admins sign in at that address plus the hidden sign-in path (the same one the website used before the admin moved out).

In `qyka-web` → **Settings → Custom Domains**, add `quikagroceries.com` (and `www.`) now, and `qykagroceries.com` (and `www.`) when you move; create the DNS records Render shows you at your registrar. The API needs nothing: it stays at `https://qyka.onrender.com`.
- set `ALLOWED_ORIGINS` (production group) to **every website address and the admin portal's address**, comma-separated, `https://` only: `https://quikagroceries.com,https://www.quikagroceries.com,https://qykagroceries.com,https://www.qykagroceries.com,https://admin.qykagroceries.com`. When the move is finished, remove the old pair. (This setting only governs browsers, i.e. the website and admin; the phone app is unaffected.)
- set the website's `NEXT_PUBLIC_API_BASE_URL` to `https://qyka.onrender.com` and `NEXT_PUBLIC_SITE_URL` to whichever website address is live (switch it at the move; search engines use it).
- once `qykagroceries.com` is live, make the old address forward to it at your registrar (a permanent redirect), so old links keep working.
- do the same, with a staging address, for the staging copy (or just use `qyka-staging-web.onrender.com`, which is fine for staging).

### 2.8 Connect the outside services to the new addresses
- **Paystack → Settings → API Keys & Webhooks:** set the webhook URL to `https://qyka.onrender.com/payments/webhook` (live) and the staging API's URL (test mode). Paystack signs each call; the server rejects unsigned ones.
- **Google Cloud → Credentials:** only if you keep Google sign-in on the website/admin: add your website addresses as authorised origins. The phone app signs in with phone codes.
- **Resend:** verify your domain, then set `EMAIL_FROM` to an address on it (until then only `onboarding@resend.dev` works).
- **Mobile app:** put the API address in `mobile/quika_mobile/eas.json`: `https://qyka.onrender.com` for the `production` profile and `https://qyka-staging.onrender.com` for `preview` (already filled in). You'll also need an Expo/EAS account and your app's bundle identifier before the first store build.

### 2.9 First sign-in
Sign in to the admin dashboard with `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`, change the password, then check **Admin → Platform → Background jobs** shows each job as recently run (that's the worker working). Also add one real market and one test agent.

---

## 3. Every setting: what it is and where it comes from

The server **refuses to start** in production, and lists every problem at once, if any of these is wrong. Production and staging use the same names; staging uses test keys.

| Setting | What it's for | Where it comes from | Production | Staging |
|---|---|---|---|---|
| `ENVIRONMENT` | Turns on the safety checks | set by the blueprint | `production` | `staging` |
| `DEBUG` | Must be off (it logs every SQL statement) | blueprint | `false` | `false` |
| `DOCS_ENABLED` | Hides the interactive API docs | blueprint | `false` (required) | optional |
| `JWT_SECRET` | Signs every sign-in | generated by Render | ≥ 32 chars | ≥ 32 chars |
| `DATABASE_URL` | Where the data is | linked to the database by the blueprint | ✓ | ✓ |
| `ALLOWED_ORIGINS` | Which website addresses (marketing + admin) may call the API from a browser | the website domains, comma-separated | `https://` only, no `localhost`, no `*` | same |
| `KYC_ENCRYPTION_KEY` | Locks saved registration forms | step 2.2 | ✓ | a different key |
| `CLOUDINARY_API_KEY` / `_SECRET` / `_CLOUD_NAME` | Private ID photos (and all uploads) | Cloudinary dashboard → API Keys | ✓ (cloud `k19bfqog`) | ✓ |
| `PAYSTACK_SECRET_KEY` / `_PUBLIC_KEY` | Taking payments | Paystack dashboard | `sk_live_...` required | `sk_test_...` |
| `SMS_API_KEY` / `SMS_SENDER_ID` | Sign-in codes by SMS | Termii | ✓ required | not used |
| `EMAIL_API_KEY` / `EMAIL_FROM` | Email codes and receipts | Resend | ✓ required | not used |
| `GOOGLE_MAPS_API_KEY`, `GOOGLE_CLIENT_ID` | Address search, Google sign-in | Google Cloud | ✓ | ✓ |
| `LIVEKIT_URL` / `_API_KEY` / `_API_SECRET` | Calls between customer and agent | LiveKit Cloud | optional | optional |
| `SENTRY_DSN` | Error reports | Sentry | recommended | optional |
| `BOOTSTRAP_ADMIN_EMAIL` / `_PASSWORD` | The first owner account | you choose | ✓ | ✓ |
| `JOBS_HEARTBEAT_URL` | "Worker is alive" ping | step 2.4 (worker service) | recommended | optional |
| `BACKUP_*` | Where encrypted backups go | steps 2.2–2.4 (backup job) | ✓ | not used |
| `WEB_CONCURRENCY`, `DB_POOL_SIZE`, `DB_MAX_OVERFLOW` | How many server processes and database connections | blueprint (2 / 5 / 5) | see "Sizing" | |

Staging deliberately has no SMS or email provider: the sign-in code is shown on screen so testers can sign in, and bank transfers are simulated. Nothing on staging can reach real customers or real money.

---

## 4. Deploying

- **Production:** merge to `main`. Render builds a new version, runs the migrations once, waits for `/health/ready` to say ok, then switches traffic. The old version keeps serving until then, so a bad build never causes downtime.
- **Staging first:** merge to `staging`, try the change there, then merge to `main`.

**How to tell a deploy failed:** Render emails you and the service shows "Deploy failed". The log says why. The usual reasons:

| You see | It means | Do |
|---|---|---|
| `Refusing to start in production: ... Fix:` followed by a list | A setting is missing or unsafe | Fix each listed setting in the environment group, redeploy |
| `/health/ready` keeps returning 503 `"reason":"database"` | The database can't be reached | Check the database service is up; check `DATABASE_URL` |
| 503 `"reason":"migrations"` | The database isn't at the version this code expects | The pre-deploy migration failed: read its log, fix, redeploy |
| Build fails | A code problem | Fix the code (tests run before you merge) |

A failed migration fails the *deploy*; the old version keeps serving.

---

## 5. Rolling back

In Render, open the service → **Events** → pick the last good deploy → **Rollback**.

> **A rollback puts the old code back. It does not undo database migrations.** That's safe only because from launch on every migration must keep the previous version working (`backend/alembic/README` has the rules: add first, switch over later, remove in a later release). If a deploy included a migration that *removed or renamed* something, do **not** simply roll back; get help, because the old code will fail against the new database.

---

## 6. Backups and restoring

Two layers:
1. **Render's own backups** of the database (included with paid plans). Check your plan's retention in the database's **Backups** tab. *(Check this once: how long they're kept and whether point-in-time recovery is included depends on the plan you chose.)*
2. **Your encrypted nightly copy** in the bucket (`daily/` keeps the newest 30, `monthly/` the 12 most recent first-of-month copies). The backup job pings the "backup" heartbeat monitor when it works.

### Restoring (and the drill)
**Do this once before launch, into the staging database, so the first time isn't on the worst day.**

1. Download the newest file from the bucket's `daily/` folder.
2. On your computer (with `age` and the Postgres tools installed, and the private key `qyka-backup.key`):
   ```
   CONFIRM=yes backend/scripts/restore_db.sh  <the downloaded file>  qyka-backup.key  <target database URL>
   ```
   The target URL is the database's **External** connection string (add your computer's IP to the database's allow-list in Render first, and remove it after). The script prints the target (password hidden) and does nothing without `CONFIRM=yes`. **It replaces everything in the target.**
3. Check the restore: sign in to the staging admin, confirm the markets, users and recent orders you expect are there.
4. Restart the staging API and worker.

To restore *production* after a disaster: do the same into a **new, empty** database, then change `DATABASE_URL` in the production group to point at it and redeploy. (Don't restore over a live database you might still need to inspect.)

If Render's backup is enough (a mistake you want to undo from this morning), use its **Restore** button on the database instead.

---

## 7. Everyday operations

### Rotating secrets
| Secret | How |
|---|---|
| **`JWT_SECRET`** | Add the new one as `JWT_SECRET`, put the *old* one in `JWT_PREVIOUS_SECRETS` (comma-separated), deploy. Everyone stays signed in; old tokens still verify but new ones use the new key. After an hour (sign-in tokens last 15 minutes, so none signed with the old key are still in use), remove the old one. (Refresh tokens aren't signed with this key, so nobody is signed out.) |
| **Paystack / Termii / Resend / Cloudinary / Google keys** | Create the new key in that service, update it in the Render group, deploy, then delete the old key in that service. |
| **`KYC_ENCRYPTION_KEY`** | Set it to `<new key>,<old key>` (new first): new forms use the new key and old ones still open. **Do not remove the old key.** There is no tool yet to re-encrypt old forms, so the old key must stay as long as any old form exists. |
| **The backup key pair** | Make a new pair, put the new public key in `BACKUP_ENCRYPTION_PUBLIC_KEY`. Keep the *old private key* for as long as you keep backups made with it. |

### Sizing (scaling by hand)
Start small: one API instance, one worker. To handle more traffic raise the API plan or `numInstances`, but watch the connection arithmetic: **(API instances × `WEB_CONCURRENCY` + 1 for the worker) × (`DB_POOL_SIZE` + `DB_MAX_OVERFLOW`) must stay under your database plan's connection limit**, leaving room for the backup job and for you. With the defaults (1 × 2 + 1) × 10 = 30 connections. Check your plan's limit in Render before raising anything.

### Alerts: what should reach you
| Alert | From | Means |
|---|---|---|
| API down or not ready | Uptime monitor on `/health/ready` | Users can't use the app |
| Worker silent | "worker" heartbeat | Unpaid orders aren't lapsing; old data isn't cleared |
| Backup silent | "backup" heartbeat | No new backup for over a day |
| New error | Sentry | A bug a user hit |
| Payment didn't confirm | Paystack dashboard → Webhooks → failed deliveries | The webhook isn't reaching the API |

---

## 7b. When something goes wrong

**"The app says it can't reach Qyka."**
1. Open `https://qyka.onrender.com/health/ready`. `ok` → the server is up (the problem is on the user's side or the app's address). 503 → read the `reason`.
2. In Render, check `qyka` (the API) and `qyka-db` aren't mid-deploy or suspended. Open the API's **Logs** and look for red lines (each log line is one JSON object; `request_id` ties a user's report to the line).
3. If a deploy just went out and things broke, roll back (section 5).

**"Sign-in codes aren't arriving."**
1. Termii dashboard: is there credit? Is the sender ID approved? Does a delivery report show the message?
2. Try another number and another network (MTN, Airtel, Glo and 9mobile each filter differently). A number on Nigeria's do-not-disturb list won't get SMS: the app offers WhatsApp or a voice call after about 45 seconds.
3. Check the API logs for `OtpDeliveryError`.

**"Payments aren't confirming."**
1. Paystack dashboard → **Webhooks**: are deliveries failing? Is the URL right (`.../payments/webhook`) and the live/test mode right?
2. Customers returning from checkout are confirmed on return too, so most stuck cases resolve themselves; a customer who paid and closed the browser relies on the webhook.
3. If a payment arrived after the order was cancelled, it is refunded to the customer's wallet automatically and they're told: check their wallet ledger.

**"Orders aren't expiring / old data isn't clearing."** The worker has stopped.
1. **Admin → Platform → Background jobs** shows each job's last run. `overdue` means no run for three times its interval.
2. Render → `qyka-worker` → **Logs**: look for a crash. Restart it from the dashboard if it's stopped.
3. A job showing an error: the message says what failed; it will retry on its next tick.

**"A deploy won't go through."** See the table in section 4.

---

## 8. Launch checklist

Tick every box. Items that need *you* (not code) are the ones most often forgotten.

**Accounts and approvals**
- [ ] Termii sender ID approved, and the account has credit
- [ ] Paystack live keys issued; webhook set to `https://qyka.onrender.com/payments/webhook`
- [ ] The website domain points at `qyka-web` and the admin address at `qyka-admin` (HTTPS works); `ALLOWED_ORIGINS` lists every website address and the admin address
- [ ] Resend domain verified; `EMAIL_FROM` uses it
- [ ] Google sign-in origin added for the real domain
- [ ] The Cloudinary and Termii keys that were pasted into chat during development have been **rotated** and the new ones set in Render

**Render**
- [ ] Production and staging both deploy from the blueprint; staging works end to end
- [ ] `qyka` (the API) shows healthy; `/health/ready` returns ok
- [ ] **Admin → Platform → Background jobs** shows every job with a recent run (the worker is alive)
- [ ] Database plan confirmed (not the free one); Render's backup retention checked

**Backups, the drill**
- [ ] `KYC_ENCRYPTION_KEY` (production *and* staging) is saved in a password manager
- [ ] The backup **private key** is saved in two places and is *not* on Render
- [ ] The first nightly backup appeared in the bucket
- [ ] **A restore drill into staging worked** (section 6)

**Monitoring**
- [ ] Uptime monitor on `/health/ready` alerts you by SMS or call
- [ ] "worker" and "backup" heartbeats are connected
- [ ] **Alerts tested:** stop the staging worker and confirm the heartbeat alert reaches you; then start it again
- [ ] Sentry receives a test error from staging

**Real-world tests (in this order, on staging first, then production)**
- [ ] One full order end to end: place, assign an agent, shop, pay, hub drop-off, rider delivery, confirm
- [ ] A real **₦100 payment with live Paystack keys**, then refund it
- [ ] A real sign-in code to a phone on **each network: MTN, Airtel, Glo, 9mobile**
- [ ] An agent registration submitted from a real phone, reviewed in the admin with photos visible, approved
- [ ] The mobile app built with the production profile signs in against production (and shows **no** on-screen sign-in code and **no** "add money instantly" button)

---

## 9. What is not done yet (honest list)

- **Error tracking in the phone app** is not wired in (the server and worker have it). Since the app is now the whole product this is the most valuable one left: adding Sentry needs a native rebuild, so do it with your first EAS build.
- **The upload to a real bucket is untested by me.** I ran the whole encrypted backup and restore inside the real backup image with the real `age` (key pair, encrypted dump, restore of every table, wrong key refused), and tested dumping, the integrity check, retention (30 daily, 12 monthly) and restoring against real Postgres. What I couldn't test is the last hop, `aws s3 cp` to *your* bucket, because there's no bucket yet. The restore drill in section 6 checks that hop too, and the first nightly run will show in the bucket.
- **No tool to re-encrypt old application forms** after a key rotation (see section 7).
- **Customer features on the website** (shop, orders, agent and rider screens) are no longer needed now that the app is the product; they still exist in the code and can be removed whenever you like. Nothing depends on them except the admin dashboard.
- **Time-based gaps found but not built:** reconciling bank payments whose notification never arrived, releasing a rider's job claim that's never collected, expiring abandoned draft orders, a payment reminder before the window closes, payouts stuck in review, auto-confirming delivery when a customer never does.
- **`render.yaml` plans and prices** are placeholders marked `TODO(plan)`; check Render's current pricing for each.
