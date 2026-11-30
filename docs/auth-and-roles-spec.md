# Qyka: sign-in, roles and applications (implementation spec)

Status: approved direction, ready to build. Written 2026-11-27. Launch is about 2026-12-27.
Scope: backend (`backend/`), mobile app (`mobile/quika_mobile/`), admin web (`frontend/`).

You are implementing this end to end. Read the whole document before touching code. Sections 2 and 3 are decisions, not suggestions. Don't re-open them. If the code contradicts something here, trust the code, stop, and note the discrepancy in your final report. Don't guess.

---

## 0. How to work

- Work in the phase order in section 9. Each phase ends with the full backend test suite green (`cd backend && pytest -q`) and `npx tsc --noEmit` clean in `mobile/quika_mobile` and `frontend`.
- Commit at the end of each phase on a feature branch (`feat/roles-and-applications`), not on `main`. Use conventional messages, as in the existing history (`feat: ...`).
- Don't push, open PRs or run migrations against any hosted database.
- Match the existing code style. The codebase explains *why* in comments, uses small service functions, and sends HTTP errors as `HTTPException` with human-readable `detail` strings that the apps show as they are. Keep doing that.
- Backend tests run on SQLite and production runs on Postgres. Anything enum- or JSON-related must work on both (see section 10, gotchas).
- The mobile app was recently integrated with a real backend. Read `mobile/quika_mobile/src/lib/api.ts`, `src/lib/session.tsx` and `src/app/(app)/index.tsx` before changing them.

---

## 1. Why this exists

Today the sign-in flow mixes two jobs: proving *who you are* (OTP) and deciding *what you are* (role).

- `users.role` is a single value. It is used both for **authorization** (`require_role(UserRole.AGENT)` on agent endpoints) and for **which app opens** (mobile routes on it). An agent's customer side is a separate boolean (`has_customer_side`) plus an `Agent.on_duty` flag, which the mobile app turns into a "view" (`viewFor` in `session.tsx`).
- The mobile registration forms (`src/components/agent/AgentRegistration.tsx`, `RiderRegistration.tsx`) collect a full KYC form (NIN, ID photo, selfie, proof of address, two guarantors, terms, e-signature, and for riders vehicle and bank details) and then **send none of it anywhere**. `submitAgentApplication` in `session.tsx` only sets local state.
- The backend already has an applications system (`app/agent_applications/`), but it stores only market, area, vehicle and a note, and only has `pending`, `approved` and `rejected`.
- KYC photos would go to Cloudinary through an **unsigned public preset** (`uploadImage` in `api.ts`). That means public URLs for ID cards and selfies. This must not ship (Nigeria Data Protection Act 2023).

Target: **identity is just a person. Each role is a separate, admin-approved grant. The active role only decides which app opens. Applications carry the full form, saved as drafts on the server, with KYC documents stored privately and the form encrypted at rest.**

---

## 2. Fixed decisions

1. **New accounts are always customers.** `verify-otp` never assigns a role from the request in production. The existing dev/test `role` shortcut stays usable by tests (see 4.6), but the mobile app no longer sends it. That change is already made in `src/app/sign-in.tsx`.
2. **Authorization comes from grants, never from the active role or the JWT.** A new `role_grants` table is the only source of "is this person allowed to act as an agent, rider, shopkeeper, customer or admin".
3. **The active role is a UI and matching concept only.** It means "which app opens" and, for agents, "on duty". It replaces `users.role`, and the column is renamed `active_role`. You must touch every read of `user.role` and classify it (see 4.3).
4. **Pending applicants see their role's dashboard, with features locked.** Someone with an open agent application (draft, pending or changes requested) lands on the agent dashboard. It shows a registration or status card, and everything that needs approval is grayed out. The same applies to riders. Server-side, they have **no grant** for that role: there is no "pending grant", and the application row *is* the pending state. Every staff endpoint refuses them because no active grant exists. The UI lock is cosmetic, and the server is the guard.
5. **At most one staff role per account (agent, rider or shopkeeper), plus an optional customer side.** The data model allows many grants, but policy allows one staff grant. Reason: the order chain is agent → hub shopkeeper → rider, with code-checked handovers between different people. One person holding two of those roles could hand goods to themselves and defeat custody. Enforce this in one function (`roles.can_grant`) so the policy is easy to change later. Admin is separate and can't be combined with anything (admins sign in with email and password only, as today).
6. **Shopkeepers are never self-serve.** They are created by an admin (existing Admin > Hubs flow). `apply_public` already refuses shopkeepers, and the in-app apply must too.
7. **KYC documents are private.** They use signed uploads to Cloudinary `type=authenticated` in a `kyc/` folder. The client never gets a lasting public URL, and admins view them through short-lived signed URLs the server generates.
8. **The application form is encrypted at rest** (Fernet, key from env). A few non-sensitive summary columns stay plaintext so admin lists can render and filter.
9. **Drafts live on the server**, autosaved as the person fills in the form. Closing the app, reinstalling or switching phones doesn't lose progress.
10. **Admin review has three outcomes:** approve, request changes (back to the applicant with a note, editable, resubmittable) and reject (final for that application, with a required reason). A rejected person may start a new application after a cooldown (platform setting, default 30 days).

---

## 3. Open items for the user (don't block on them)

Build with the defaults below. List these in your final report so the user can confirm.

| Item | Default to build with |
|---|---|
| Cloudinary API key and secret for signed uploads (the server has only `cloudinary_cloud_name` today) | Add `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` settings. If unset in development, fall back to the current unsigned flow **with a loud warning log**. If unset in production, refuse to start. |
| `KYC_ENCRYPTION_KEY` | Required in production (startup check). In dev and tests, use a fixed dev key from settings with a warning. |
| Reapply cooldown after rejection | 30 days, as platform setting `application_reapply_cooldown_days`. |
| Termii sender ID | Already integrated (`app/auth/otp_delivery.py`). Remind the user that Nigerian sender-ID registration takes days, so it must be requested now. No code. |

---

## 4. Backend

### 4.1 Current state (read these first)

- `app/auth/models.py`: `User` (has `role`, `has_customer_side`, `status`, `admin_level`) and `OtpCode`.
- `app/core/security.py`: `create_access_token(user_id, role)` puts `role` in the JWT, used only to pick the admin token lifetime. `get_current_user` reloads the user from the DB on every request (good: it already refuses suspended accounts immediately). `get_customer_user` checks `has_customer_side`. `require_role(*roles)` checks `user.role`.
- `app/core/enums.py`: `UserRole`, `UserStatus`, `ApplicationStatus` (pending, approved, rejected), `ApplicationKind` (agent, rider, shopkeeper), `RiderStatus`.
- `app/agent_applications/`: model `AgentApplication` (table `agent_applications`), service (`apply`, `apply_public`, `approve`, `reject`, `_account_for`), routes under `/agent-applications`.
- Role profile tables, which hold operational data and stay:
  - `Agent` (in `app/markets/models.py`): `user_id`, `assigned_market_id`, `is_available`, `on_duty`, `verified_at`, ...
  - `Rider` (in `app/riders/models.py`): `user_id`, `phone`, `status: RiderStatus`, `application_id`, ...
  - `Hub` (in `app/hubs/models.py`): `user_id`, `market_id`, `is_active`.
- `app/admin/service.py::promote_to_agent` and `app/markets/service.py::set_duty` (route `PATCH /markets/agents/me/duty`).
- `app/auth/routes.py`: `verify-otp` (dev-only `role` in body), `/auth/me`, `/auth/me/register-customer`, `/auth/google`.

Run `grep -rn 'UserRole\.\|\.role\b\|has_customer_side\|require_role\|on_duty' app --include='*.py'` and keep the list. There are about 130 hits across about 25 files, and every one gets classified in 4.3.

### 4.2 New and changed schema (one Alembic migration, plus a second for the column drop)

**Enums (`app/core/enums.py`)**
- `GrantStatus`: `ACTIVE = "active"`, `SUSPENDED = "suspended"`.
- `ApplicationStatus`: add `DRAFT = "draft"`, `CHANGES_REQUESTED = "changes_requested"` and `WITHDRAWN = "withdrawn"`. Keep the existing values.
- `KycPurpose`: `ID_DOCUMENT`, `SELFIE`, `ADDRESS_PROOF`, `GUARANTOR_ADDRESS_PROOF`, `DRIVERS_LICENCE`, `VEHICLE_PAPERS`, `SIGNATURE`. Check the mobile forms for anything missed, and add only what the forms actually collect.

**`role_grants`** (new model in `app/auth/models.py`, or a new `app/roles/` package; your call, keep it tidy)
| column | type | notes |
|---|---|---|
| id | uuid pk | |
| user_id | uuid, indexed | FK to users.id if the project uses FKs elsewhere, otherwise match existing convention (the current models mostly don't declare FKs) |
| role | `UserRole` | |
| status | `GrantStatus` | default active |
| application_id | uuid null | the application that produced it |
| granted_by | uuid null | admin id. Null for migration backfill and self-registration (customer). |
| granted_at | timestamptz | server default now |
| suspended_at / suspended_by / suspension_reason | null | |
| unique(user_id, role) | | one row per role, reactivated rather than duplicated |

**`users`**
- Rename `role` to `active_role` (same enum type). In Postgres this is a column rename, not a new enum.
- `has_customer_side`: backfill into grants (below), then drop the column in a **second** migration in the same phase once the code no longer reads it. `UserOut.has_customer_side` stays as a computed field so the web frontend keeps working (see 4.5).

**`agent_applications`** (keep the table and class names, which avoids churn; the module docstring should say it covers all kinds)
Add:
| column | type | notes |
|---|---|---|
| form_encrypted | Text null | Fernet token of the JSON form (section 4.4) |
| form_version | int, default 1 | bump when the form shape changes |
| submitted_at | timestamptz null | set on draft to pending |
| updated_at | timestamptz | onupdate now |
| review_note | Text null | reason on reject, or what to fix on changes requested. Required for both. |

Keep plaintext summary columns: `kind`, `user_id`, `full_name`, `phone`, `market_id`, `area`, `vehicle`, `status`, `note`, `reviewed_by`, `reviewed_at`, `created_at`. On every draft save, copy these out of the form.

Add a constraint in service code (not the DB): at most one **open** application (draft, pending or changes_requested) per (user_id, kind).

**`kyc_uploads`** (new)
| column | type | notes |
|---|---|---|
| id | uuid pk | referenced from the form JSON |
| user_id | uuid, indexed | owner |
| purpose | `KycPurpose` | |
| public_id | str | Cloudinary public id, generated by the server: `kyc/{user_id}/{uuid}` |
| created_at | timestamptz | |
| confirmed_at | timestamptz null | set when the client reports the upload finished (4.4) |

**Backfill (in the migration)**
- Every user with `role = admin`: grant(admin, active).
- Every user with `has_customer_side = true` and role not admin: grant(customer, active).
- Every `Agent` row: grant(agent, active). For agents with `on_duty = false`, set `active_role = customer` if they have a customer grant.
- Every `Rider` with a `user_id`: grant(rider, active if `RiderStatus.ACTIVE`, else suspended).
- Every `Hub` with a `user_id`: grant(shopkeeper, active if `is_active`, else suspended).
- A user whose `role` is a staff role with no matching profile row: grant that role anyway and **log it** in the migration output. It's a data inconsistency the user should know about.
- Existing applications with status pending stay pending, and `form_encrypted` stays null. Admin UI must handle forms without form data (show the summary columns).
- The downgrade must restore `role` and `has_customer_side` from grants.

**Platform settings** (`app/platform_settings/registry.py`): add `application_reapply_cooldown_days` (int, default 30).

### 4.3 The `user.role` audit (the core of this work)

Rename the attribute, then fix every compile and test failure **deliberately**. Don't add a `role` property alias on `User`: an alias would quietly keep the old meaning everywhere, which is exactly the bug class this removes. Classify each use:

- **Authorization** ("may this person do X?") → grants. Use `require_role(...)`, `roles.has_active(db, user, role)` or `get_customer_user`.
- **View or routing** ("what app or home do they see?", "is this agent on duty for matching?") → `user.active_role`.
- **Display or filtering** (admin user list filter by role, labels) → usually grants. A user can hold several, so a filter means "has an active grant of X".

Create `app/core/roles.py` (or `app/roles/service.py`) with the only functions anything else uses:

```python
STAFF_ROLES = {UserRole.AGENT, UserRole.RIDER, UserRole.SHOPKEEPER}

async def grants_for(db, user_id) -> list[RoleGrant]
async def active_roles(db, user_id) -> set[UserRole]
async def has_active(db, user, role) -> bool
async def can_grant(db, user, role) -> None   # raises 409 with a human detail if policy forbids (decision 5)
async def grant(db, *, user, role, by: User | None, application_id=None) -> RoleGrant   # creates or reactivates, calls can_grant, writes audit
async def suspend(db, *, user, role, by: User, reason: str) -> RoleGrant   # also falls active_role back (below)
async def reactivate(db, *, user, role, by: User) -> RoleGrant
async def set_active_role(db, *, user, role) -> User   # must hold an active grant; agent rules below
```

Rules:
- `grant` and `reactivate` also create or enable the profile row: `Agent` via the existing `promote_to_agent` logic (fold it in here, and make `promote_to_agent` call `roles.grant`), `Rider` row, or `Hub.is_active`. Keep profile creation in exactly one place per role.
- `suspend` sets the profile to inactive (`Agent.is_available = False` and `on_duty = False`; `Rider.status = SUSPENDED`; `Hub.is_active = False`). If the suspended role was the `active_role`, it switches `active_role` to customer when they hold that grant, otherwise leaves it (the app then shows the suspended state).
- `set_active_role(agent)` sets `Agent.on_duty = True`. Switching away from agent sets it False and must keep today's refusal while an agent has a live order. Move that check out of `markets.service.set_duty` into here, and have `set_duty` call `set_active_role` so `PATCH /markets/agents/me/duty` keeps working for the web app.
- Auto-assignment and matching must keep requiring `Agent.on_duty and Agent.is_available` (plus `verified_at` when `require_verified_agents` is on), **and** an active agent grant. Find the matching queries (`grep -rn "on_duty" app`) and add the grant join. A suspended agent must never be proposed for an order.

`require_role(*roles)` in `core/security.py` changes to: load active grants (one indexed query), and allow if any requested role is among them. The `must_change_password` check stays. Keep `checker.roles` for tests.

Response detail strings matter, because the mobile app shows them:
- No grant and an open application for that role: 403 with `"Your application is still being reviewed"` (pending), `"Finish your registration to unlock this"` (draft or changes requested).
- Grant suspended: 403 with `"Your <role> account is paused. Contact support."`
- Neither: 403 with `"Insufficient permissions"` (unchanged).

Also return a machine-readable code alongside: `HTTPException(status_code=403, detail=..., headers={"X-Qyka-Reason": "application_pending" | "registration_incomplete" | "role_suspended" | "forbidden"})`. Check how `api.ts` builds `ApiError`. If it can't read headers, use a structured `detail` only if the existing frontends tolerate it; otherwise use headers.

`get_customer_user` checks for an active customer grant instead of `has_customer_side`.

`create_access_token(user_id, role)` becomes `create_access_token(user)`. Drop the `role` claim entirely, and decide token lifetime by whether the user holds an admin grant. Add a test that a token minted before a grant was suspended is refused on a staff endpoint straight away.

`/auth/me/register-customer`: becomes `roles.grant(customer)`.

`verify-otp` and Google sign-in: "is admin" checks become `has_active(admin)`. New accounts get a customer grant on creation (`get_or_create_user` and `login_or_create_with_google`).

### 4.4 Applications API (rewrite `app/agent_applications/`)

Keep every existing route working for the web frontend (`POST /agent-applications`, `/public`, `GET /me`, `GET ""`, `/approve`, `/reject`), and extend them. New and changed routes, all under `/agent-applications`:

| Method and path | Who | Behaviour |
|---|---|---|
| `POST /` | signed in | **Changed.** Body `{kind: "agent"\|"rider", market_id?: uuid}`. Creates a **draft** (not pending). Refuses shopkeeper (422, same copy as `apply_public`). Refuses if the user already has an active grant of that kind (409 "You're already an agent"), if `can_grant` would refuse (409), if an open application of that kind exists (return the existing one with 200 instead, which is idempotent for the mobile sign-in path), or if a rejection is inside the cooldown (409 "You can apply again on <date>"). Legacy body `{market_id, note}` with no `kind` still works: treat it as kind=agent, create the draft and submit it immediately, so the web Settings flow keeps behaving. |
| `GET /me` | signed in | Unchanged shape plus `submitted_at`, `review_note`, `updated_at`. **Never** includes the form. |
| `GET /{id}/form` | owner | Decrypted form JSON for the owner's own application (to resume a draft). 404 for anyone else. |
| `PUT /{id}/form` | owner | Body: the full form JSON (the client always sends the whole object). Only while draft or changes_requested (else 409). Validates *shape* loosely (a pydantic model with all fields optional). Re-encrypts and updates the summary columns. Idempotent. |
| `POST /{id}/submit` | owner | Validates the form **strictly** with a per-kind pydantic model mirroring the mobile `validate()` rules (NIN 11 digits, Nigerian mobile, guarantor rules including "a guarantor can't use your own number", every required upload present, every referenced `kyc_uploads.id` belongs to this user and is confirmed, all agreements true, signature name matches the applicant's full name the way `SignStep.validateSign` does). Moves to pending, sets `submitted_at`, notifies admins (use the existing notifications module if it supports admin recipients; otherwise skip and note it). Returns the application. 422 with a field-keyed error dict on validation failure, so the app can highlight fields. |
| `POST /{id}/withdraw` | owner | Draft, pending or changes_requested → withdrawn. |
| `GET /` | admin | Unchanged, plus filters for the new statuses. The default list in the admin UI is pending. |
| `GET /{id}` | admin | Summary plus decrypted form plus `documents: [{id, purpose, url}]` where `url` is a Cloudinary **signed, expiring** delivery URL (10 minutes). Audit-log the view (the router already uses `AuditedRoute`; confirm reads are logged, and if not, log this one explicitly, since viewing KYC is sensitive). |
| `POST /{id}/approve` | admin `application.approve` | Pending only. Calls `_account_for` (keep the public-application path), then `roles.grant(kind, application_id=…)`, sets `active_role` to that role, and fills the profile from the form (Agent market; Rider area, vehicle, plate and so on). For riders, if bank details are in the form, try to save them through the existing payouts account service. A failure there must not fail the approval; log it and leave it for the rider to fix in Payouts. Notifies the applicant. |
| `POST /{id}/request-changes` | admin `application.approve` | Pending → changes_requested. Body `{note}` required. Notifies the applicant. |
| `POST /{id}/reject` | admin `application.reject` | Body **now requires** `{note}` (reason). Pending or changes_requested → rejected. Notifies the applicant. Update the web admin to send it. |

Admin role management (in `app/admin/routes.py`, guarded like the existing agent verify and duty routes):
- `POST /admin/users/{user_id}/roles/{role}/suspend` with body `{reason}`.
- `POST /admin/users/{user_id}/roles/{role}/reactivate`.
- Include `roles: [{role, status}]` in the admin user list and detail outputs.

**Encryption** (`app/core/crypto.py`): `encrypt_json(obj) -> str` and `decrypt_json(token) -> dict` using `cryptography.fernet.Fernet(settings.kyc_encryption_key)`. Add `cryptography` explicitly to `requirements.txt`; it's currently only a transitive dependency via `python-jose[cryptography]`. Support key rotation by accepting a comma-separated key list with `MultiFernet`; the first key encrypts.

**KYC uploads** (new routes, e.g. `app/uploads/` or inside applications):
- `POST /kyc-uploads` with body `{purpose}` → server creates a `kyc_uploads` row and returns signed upload params: `{upload_url, api_key, timestamp, signature, public_id, type: "authenticated", id}`. Signing follows Cloudinary's documented signed-upload scheme with `CLOUDINARY_API_SECRET`. Rate-limit to about 30 per user per hour (simple count query, like the OTP limiter).
- `POST /kyc-uploads/{id}/confirm` (owner) → sets `confirmed_at`. Optional hardening: verify the asset exists via the Cloudinary Admin API, using httpx like `otp_delivery.py` does, with the same `_transport` test seam.
- The form JSON references uploads by **`kyc_uploads.id`**, never by URL.
- `core/media.py::is_our_cloudinary_url` stays for non-KYC images. KYC URLs must never be accepted in any other image field.

**Form JSON shape** (`form_version` 1). Mirror the mobile `Form` types exactly, replacing every photo URI with an upload id:

```jsonc
// agent
{ "full_name": "", "phone": "+234…", "email": "", "address": "", "address_proof": "<kyc_upload_id>",
  "nin": "12345678901", "id_document": "<id>", "market_id": "<uuid>", "selfie": "<id>",
  "guarantors": [ { "name": "", "phone": "+234…", "relationship": "", "address": "", "address_proof": "<id>" }, {…} ],
  "agreements": { "engagement": true, "payment": true, "conduct": true },
  "signature": { "name": "", "date": "YYYY-MM-DD", "agree_all": true } }
// rider: same identity block, plus
{ "emergency_contact": { "name": "", "phone": "", "relationship": "" },
  "vehicle": { "type": "", "plate": "", "licence_number": "", "licence_photo": "<id>", "papers_photo": "<id>" },
  "areas": ["…"], "bank": { "bank_code": "", "account_number": "", "account_name": "" },
  "agreements": { "engagement": true, "job": true, "conduct": true } }
```

Check `RiderRegistration.tsx`'s `Form` type and `validate()` for the exact rider fields and adjust. Field names here are snake_case, and the mobile maps them. The rider form's step labels are `Your details`, `Vehicle`, `Area & pay`, `Guarantors`, `Terms`, `Sign`.

### 4.5 `/auth/me` (UserOut)

Add:
```jsonc
"active_role": "agent",
"roles": [ { "role": "agent", "status": "active" }, { "role": "customer", "status": "active" } ],
"applications": [ { "id": "…", "kind": "agent", "status": "pending", "review_note": null, "submitted_at": "…" } ]  // open + most recent closed per kind
```
Keep `role` (= `active_role`) and `has_customer_side` (= has an active customer grant) as computed fields so the web frontend doesn't break. Mark both deprecated in a comment.

Add `PUT /auth/me/active-role` with body `{role}` → `roles.set_active_role`. This is how every client switches view.

### 4.6 Dev and test conveniences

- Keep `verify-otp`'s dev-only `role` in non-production, but implement it through `roles.grant(...)` so tests get real grants and profiles. Admin stays excluded.
- Update `tests/conftest.py` helpers (`make_hub`, `make_rider`, any agent helpers) to go through `roles.grant`.
- `app/dev/routes.py` uses roles in places (7 hits). Classify them like everything else.

### 4.7 Backend tests (add; don't just fix existing ones)

New file `tests/test_roles.py`:
- A new OTP user has exactly one customer grant and `active_role` customer.
- `require_role(AGENT)` refuses a customer (403, "forbidden" reason), a draft applicant ("registration_incomplete"), a pending applicant ("application_pending") and a suspended agent ("role_suspended"), and allows an active agent.
- A suspended agent's existing token is refused immediately, and the agent is never auto-assigned an order.
- `can_grant` refuses a second staff role (agent + rider), allows staff + customer, and refuses admin + anything.
- `set_active_role` refuses a role without an active grant, and refuses leaving agent while an order is live (port the existing duty test).
- The `PATCH /markets/agents/me/duty` alias still works.
- Migration backfill: write a test that builds pre-migration-shaped rows and runs the backfill function. Put the backfill logic in a plain function the migration calls, so it's testable on SQLite.

New file `tests/test_applications_flow.py`:
- Draft create is idempotent. `PUT` saves and `GET /form` returns the decrypted data. The DB column is not plaintext (assert the NIN string is absent from `form_encrypted`).
- `submit` with missing fields gives 422 with field keys. A foreign `kyc_upload` id is refused. An unconfirmed upload is refused.
- `submit` → pending. Editing a pending form is refused (409).
- Admin request-changes → editable again → resubmit → approve gives grant, profile, `active_role` and a notification.
- Reject requires a note. The reapply cooldown is enforced. Withdraw works.
- Non-owner and non-admin access to `/{id}/form` and `/{id}` gives 404 or 403.
- Shopkeeper in-app apply gives 422.
- Public application → approve still creates or links the account (existing tests in `test_public_applications.py` must still pass).
- KYC upload signing returns a valid signature. Compute the expected value in the test with the documented algorithm and a test secret.

All existing tests must pass. Where one asserts the old `"role"` meaning, update it consciously and say so in the commit message.

---

## 5. Mobile app (`mobile/quika_mobile`)

### 5.1 Current state

- `src/app/welcome.tsx`: three choices. Customer → `continueAsGuest()`. Agent and rider → `/sign-in?role=…`.
- `src/app/sign-in.tsx`: OTP. It already no longer sends `role`, and it stores the Welcome intent in `src/lib/postSignIn.ts` before verifying.
- `src/app/(app)/index.tsx`: routes on `user.role`. If the account is a customer and `postSignIn` holds agent or rider, it redirects to `/customer/apply?role=…`. **This is a stopgap and is replaced below.**
- `src/lib/session.tsx`: `viewFor()` turns agent + `on_duty` into a view. `agentStatus` and `agentMarket` are local-only. `switchRole` calls `setDuty`. `submitAgentApplication` is local-only.
- `src/components/AccountView.tsx`: shows apply buttons and status from the local `agentStatus`.
- `src/components/agent/AgentRegistration.tsx`: hardcoded `MARKETS` string list. It must use `api.getMarkets()` and store `market_id`.
- `src/components/agent/RiderRegistration.tsx`, `GuarantorSection.tsx`, `SignStep.tsx`, `AnglePhotos.tsx`, `formParts.tsx` (`UploadField`).

### 5.2 Session model

Replace the local role and status logic with server truth:

```ts
type RoleName = 'customer' | 'agent' | 'rider' | 'shopkeeper';
type Grant = { role: RoleName; status: 'active' | 'suspended' };
type ApplicationSummary = { id: string; kind: 'agent' | 'rider'; status: 'draft' | 'pending' | 'changes_requested' | 'approved' | 'rejected' | 'withdrawn'; review_note: string | null; submitted_at: string | null };
// on User (from /auth/me):
active_role: RoleName; roles: Grant[]; applications: ApplicationSummary[];
```

- Delete `viewFor`, the local `agentStatus` and `agentMarket` state, and `submitAgentApplication`. Expose derived helpers instead: `hasRole(role)`, `openApplication(kind)` and `home()` (5.3).
- `switchRole(role)` → `PUT /auth/me/active-role`, then refetch `me`. It's offered between any two **active** grants. Show the server's refusal message as it is.
- Refetch `/auth/me` on app foreground (`AppState` change to active) and every 60 seconds while a pending application is open. That's how approval "arrives". Also refetch on any 403 carrying the `role_suspended` reason.
- Remove `postSignIn.ts` once 5.3 is in. The intent becomes a server draft immediately after sign-in.

### 5.3 Routing (`src/app/(app)/index.tsx`)

The home is decided in this order:

1. `active_role` is a staff role with an **active** grant → that dashboard (`/agent`, `/rider`, `/shopkeeper`).
2. `active_role` is a staff role with a **suspended** grant → that dashboard in suspended mode (5.5).
3. There is an **open** application (draft, pending or changes_requested) for agent or rider → that role's dashboard in **locked** mode (5.4).
4. Otherwise → `/customer/new-order`.

Sign-in intent: in `sign-in.tsx`, after `acceptToken`, if the Welcome pick was agent or rider, call `POST /agent-applications {kind}` (idempotent; it returns the existing open one). Then refetch `me`. Routing rule 3 then lands them on the locked dashboard. Errors:
- "already an agent": ignore; rule 1 handles it.
- `can_grant` refusal, for example an existing rider picking agent: show the server message on a small sheet with "Continue as <current role>".
- Cooldown: show the message and continue to the normal home.

Make sure this happens **before** the protected stack swaps screens. Either await the draft call inside `verify` before `acceptToken` sets the user (call it with the fresh token), or keep a tiny pending intent that `index.tsx` resolves. Pick whichever is race-free and explain the choice in a code comment.

Guest customers (`continueAsGuest`) are unchanged.

### 5.4 Locked dashboard (pending, draft or changes requested)

Applies to both the agent tabs (`src/app/(app)/agent/(tabs)/*`) and the rider screens (`src/app/(app)/rider/*`).

- At the top of the home tab, a status card driven by the application status:
  - **Draft:** "Finish your registration", with a progress line (step X of N, from the saved form), and a button that opens the form at the first incomplete step.
  - **Pending:** "We're reviewing your registration", with the submitted date and what happens next ("We'll call you on +234… within 2 working days"; keep copy like that, with no invented promises beyond what the user approves, and leave a `TODO(copy)` if unsure).
  - **Changes requested:** the admin's `review_note`, and a button to edit and resubmit.
  - **Rejected** (shown when there's no open application but the latest closed one is rejected, and they had chosen this role): the reason and "You can apply again on <date>". Then fall back to the customer home on the next launch. Only show this once (persist a seen flag in AsyncStorage keyed by application id).
- Everything that needs a grant is visibly locked: the on-duty or availability toggle, job lists, claim and accept buttons, earnings and payouts, messages, and the hub drop-off. Use one shared `<Locked>` wrapper (reduced opacity, lock glyph, press shows a toast or sheet saying why). Don't scatter `if` checks.
- **The locked dashboard must not call grant-only endpoints.** It would get 403s and the polling stores would spam errors. Gate `agentData`, `agentOrderStore`, `riderStore` and the rest on `hasRole('agent' | 'rider')`, not on route.
- Still available: profile and account, language, notifications, support, a "How it works" walkthrough if one exists, and switching to the customer view if they hold a customer grant.
- Account tab (`AccountView.tsx`): replace the `agentStatus` logic with application and grant data. "Become an agent" and "Deliver with Qyka" buttons appear only when `can apply` (no grant, no open application, not in cooldown, and no other staff grant, per decision 5).

### 5.5 Suspended mode

The dashboard shows "Your <role> account is paused. Contact support." plus a support contact (find the existing support entry point in the app). Everything is locked as in 5.4. If they hold a customer grant, offer switching to customer.

### 5.6 Registration forms → server

- On open: `GET /agent-applications/{id}/form` and hydrate. Map snake_case to the existing camelCase `Form`, and keep the components' internal shape.
- Autosave: debounce 800 ms after any change and on step change → `PUT /{id}/form` with the whole form. Show a subtle "Saved" or "Saving…" indicator. On network failure keep local state, retry on the next change, and show "Not saved: check your connection".
- Photos: `UploadField` currently yields a local URI. Add `uploadKyc(uri, purpose)` to `api.ts`: `POST /kyc-uploads` → upload to `upload_url` with the signed params (FormData, the same way `uploadImage` does) → `POST /kyc-uploads/{id}/confirm` → return the id. Store the id in the form, keep the local URI only for the preview, and never store a Cloudinary URL. In development, if the server reports signed uploads are not configured, `uploadKyc` falls back to `uploadImage` and stores the returned URL in the field. The server accepts that only when `CLOUDINARY_API_SECRET` is unset and the environment is not production.
- Market picker: replace the hardcoded `MARKETS` with `api.getMarkets()`, and store `market_id`.
- Submit: `POST /{id}/submit`. On 422, map the field errors to the existing `errors` object and jump to the first step that has one. On success, show the existing `RegistrationDone`, then return to the locked dashboard, which now shows pending.
- `src/app/(app)/customer/apply.tsx` stays as the route for applying from the customer account tab. It creates the draft first (same idempotent call) if none exists.

### 5.7 Mobile checks

There's no mobile test runner. Verify with `npx tsc --noEmit` and `npx expo lint` if configured. If you can run the app against a local backend, walk these flows and report what you saw; otherwise say plainly that they weren't run:
- New number → "I shop the market" → OTP → locked agent dashboard (draft card) → fill partway → kill app → reopen → progress kept → submit → pending card.
- Admin approves in web → app foregrounded → unlocked agent dashboard.
- Admin requests changes → note shown → edit → resubmit.
- An existing rider number picks "I shop the market" → refusal sheet → continues as rider.
- Agent switches to customer view and back.

---

## 6. Admin web (`frontend/`)

Read `src/screens/admin/AdminAgents.tsx`, `AdminRiders.tsx`, `AdminHubs.tsx`, `src/components/admin/ApplicationCard.tsx`, and the API client they use (`api.getAgentApplications`, `approveAgentApplication`, `rejectAgentApplication`).

- **Application detail view.** Clicking a card opens a full review panel: every form field grouped like the mobile steps, document thumbnails from the signed URLs (they expire, so refetch the detail on open and don't cache the URLs), guarantors, agreements and signature. Older applications without form data show the summary fields and "Submitted before full forms" text.
- **Actions:** Approve, Request changes (note required) and Reject (reason required). Disable them for non-pending applications.
- **Tabs or filters:** Pending (default), Changes requested, Approved, Rejected. Drafts are not shown to admins.
- **Roles on users.** Wherever the admin shows a user, show their grants with status chips. On agent, rider and hub detail pages, add Suspend (reason required) and Reactivate actions using the new endpoints. If an existing "deactivate rider" or "deactivate hub" action exists, make it call the new endpoint so there's one path.
- **The `role` filter** on the admin users list (`params={"role": "admin"}` in tests) now means "holds an active grant".
- Settings → "apply to be an agent" (`src/screens/shared/Settings.tsx`) and the public `RiderApplicationWizard` and `EarnPage` must keep working. The legacy endpoints are preserved for this. Don't redesign them in this project.

---

## 7. Security checklist (verify each before you finish)

- [ ] No endpoint authorizes on `active_role` or on a JWT claim. Grep for `active_role` in route guards, which should give zero hits.
- [ ] Every staff endpoint uses `require_role` (or an explicit `roles.has_active`). Write a test that walks `app.routes` and asserts that every route under `/agent`, `/riders`, `/hubs` and the agent-only `/orders/*` and `/delivery/*` actions has a role guard. The existing `checker.roles` attribute makes this possible. Allowlist the intentionally public ones explicitly.
- [ ] Matching and auto-assignment exclude agents without an active grant.
- [ ] KYC: no lasting public URL is ever returned to any client, signed URLs expire in at most 10 minutes, KYC upload ids are owner-checked on submit, and an admin view of a KYC detail is audit-logged.
- [ ] `form_encrypted` never contains plaintext PII (test). The NIN never appears in logs: check every `logger` call you add, and the `AuditedRoute` request logging, because it must not log request bodies of `PUT /form`. Read `app/admin/guards.py` to confirm.
- [ ] Production startup fails if `KYC_ENCRYPTION_KEY` or the Cloudinary signing secret is missing.
- [ ] The dev `role` in `verify-otp` is still refused when `environment == "production"` (existing test, keep it).
- [ ] Admin can't be granted together with anything else, and admin still can't sign in with OTP or Google.

---

## 8. Out of scope (don't build)

- Redesigning the Welcome screen or the public marketing application pages.
- Push notifications (the app polls, and that stays).
- Changing the order or hub custody flow, payouts logic, or agent verification (`verified_at`). Only add the grant check to matching.
- Shopkeeper self-application.
- Multiple staff roles per person. The model supports it, and the policy forbids it (decision 5).

---

## 9. Phases

1. **Schema and roles core.** Enums, `role_grants`, `kyc_uploads`, application columns, migration 1 (add, backfill, rename `role` to `active_role`), `roles` service, `require_role`, `get_customer_user`, `create_access_token(user)`, and the full `user.role` audit (4.3). Existing tests are green, plus `test_roles.py`. Commit.
2. **Applications API, crypto and KYC uploads.** Section 4.4, the `/auth/me` additions and active-role endpoint (4.5), admin role suspend and reactivate, and `test_applications_flow.py`. Commit.
3. **Drop `has_customer_side`.** Migration 2, after confirming no code reads it. The computed `UserOut` field stays. Commit.
4. **Admin web.** Section 6. `tsc` clean. Commit.
5. **Mobile session and routing.** Sections 5.2, 5.3 and 5.5, removing `postSignIn` and `viewFor`. Commit.
6. **Mobile locked dashboards and forms to the server.** Sections 5.4 and 5.6. Commit.
7. **Security checklist** (section 7), the route-guard test, and the final full run. Commit.

---

## 10. Gotchas

- **Postgres enum values:** `ALTER TYPE … ADD VALUE` can't run inside a transaction block on older Postgres versions, and the new value can't be used in the same transaction. In Alembic, use `op.execute` inside `with op.get_context().autocommit_block():` for the `ADD VALUE` statements, and backfill in a later step. Find the actual enum type names in previous migrations (`alembic/versions/`) and don't assume them. SQLite stores these enums as strings, so tests won't catch this. Read the migration carefully.
- **The enum for `active_role`** is the same type as the old `role`. A rename doesn't touch the type.
- **SQLite returns naive datetimes** (see the `_aware` helper in `admin/service.py`). Use the same pattern when comparing the cooldown dates.
- **JSON columns:** the form is stored encrypted as Text, so there's no JSONB dependency. Keep it that way.
- **`AuditedRoute`** (`app/admin/guards.py`) wraps the applications router. Check what it records so PII from `PUT /form` and the admin detail response isn't written to the audit log body. Record the fact of access, not the content.
- **Mobile polling stores** (`orderStore`, `agentData`, `riderStore`, `hubStore`, `inbox`, `notifications`) are reset on sign-in and sign-out in `session.tsx`. Keep that, and gate their start on grants (5.4).
- **The OTP limits** (resend cooldown and hourly cap) will bite you during manual mobile testing. Use fresh numbers, or the test config that disables the cooldown.
- **The web frontend still reads `role`, `has_customer_side` and `on_duty`** (about 45 references). They stay valid through the computed fields and the duty alias. Don't break them silently. If you change one, check every caller.

---

## 11. Final report (what to tell the user when done)

- What was built, by phase, with commit hashes.
- Test results (counts) and `tsc` results for both apps, pasted, not summarised.
- Which manual mobile flows from 5.7 were actually run and what happened, and which were not run.
- The data inconsistencies the backfill logged.
- The open items from section 3, still to confirm.
- Anything in this spec you found to be wrong against the code, and what you did about it.
