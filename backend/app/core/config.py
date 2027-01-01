from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_JWT_SECRET = "change-me-in-production"
_DEFAULT_DATABASE_URL = "postgresql+asyncpg://quika:quika@db:5432/quika"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # App
    app_name: str = "Qyka Groceries"
    environment: str = "development"
    # Serve the interactive API docs (/docs, /redoc, /openapi.json). On by default;
    # set DOCS_ENABLED=false to hide them.
    docs_enabled: bool = True
    debug: bool = True
    # Logs: "json" (one JSON object per line, for Render's log search) or
    # "plain" (readable, for a terminal). Empty = json when deployed, plain otherwise.
    log_format: str = ""
    # Error tracking (Sentry). Empty DSN = off. Personal data is scrubbed before
    # anything is sent (core/scrub.py); 0.1 = look at one request in ten for timings.
    sentry_dsn: str = ""
    sentry_traces_sample_rate: float = 0.1

    # Database
    database_url: str = _DEFAULT_DATABASE_URL
    # Connections each process may hold open: pool_size, plus max_overflow in a
    # burst. Keep (API instances x uvicorn workers + 1 worker) x (pool_size +
    # max_overflow) under the database plan's connection limit, with room left
    # for the backup job and an admin's psql.
    db_pool_size: int = 5
    db_max_overflow: int = 5

    @field_validator("database_url")
    @classmethod
    def _async_driver(cls, v: str) -> str:
        """Hosts like Render hand out plain postgres:// / postgresql:// URLs;
        the app (and alembic) need the asyncpg driver spelled out. Neon's
        URLs also end in ?sslmode=require&channel_binding=require: asyncpg calls
        the first one `ssl` and doesn't know the second."""
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                v = "postgresql+asyncpg://" + v[len(prefix):]
        if v.startswith("postgresql+asyncpg://") and "?" in v:
            base, query = v.split("?", 1)
            params = [
                "ssl=" + p.split("=", 1)[1] if p.startswith("sslmode=") else p
                for p in query.split("&")
                if p and not p.startswith("channel_binding=")
            ]
            v = base + ("?" + "&".join(params) if params else "")
        return v

    # Auth
    jwt_secret: str = _DEFAULT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    # The access token is short on purpose (15 minutes): staying signed in is
    # the refresh token's job, and a session can be ended server-side
    # (auth/sessions.py), which takes effect on the very next request.
    access_token_expire_minutes: int = 15
    # A refresh token slides forward with each use, up to the absolute cap.
    refresh_token_slide_days: int = 60
    refresh_token_max_days: int = 180
    # Old signing keys still accepted for VERIFYING (comma-separated), so the
    # signing secret can be rotated without signing everyone out at once.
    jwt_previous_secrets: str = ""
    # Web only: keep the refresh token in an httpOnly cookie instead of
    # handing it to the page. Needs the site and API to share a registrable
    # domain (e.g. qyka.com.ng + api.qyka.com.ng) - see the runbook.
    web_refresh_cookie: bool = False
    # Admin sessions are deliberately short: the sign-in is re-asked after this
    # long, however busy the admin is (customers/agents keep the 24h token above).
    admin_token_expire_minutes: int = 60
    # Every admin signs in with a code from an authenticator app as well as their password. An admin without
    # it set up is walked through setting it up at their next sign-in.
    admin_2fa_required: bool = True

    # Admin bootstrap — on every startup, ensures a single admin account
    # exists with this email/password (role=admin). Leave both unset if you
    # don't need an auto-provisioned admin account. Admins sign in with
    # email+password only (POST /admin/login), never phone/OTP.
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None

    # CORS — comma-separated origins allowed to call this API. Defaults to
    # the local Vite dev server; a real deployment must set this to the
    # frontend's actual origin(s), or the browser will block every request.
    allowed_origins: str = "http://localhost:3003,http://localhost:3004,http://localhost:3000,http://localhost:5173"

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    # OTP
    otp_expire_minutes: int = 2
    # Request-side abuse cap: max codes a phone number may request per hour.
    otp_max_requests_per_hour: int = 5
    # Verify-side brute-force cap: wrong guesses allowed against one code
    # before it's locked (invalidated) and a fresh one must be requested.
    otp_max_verify_attempts: int = 5

    # Google Maps Platform (Places API New) - delivery address search. Server-side only.
    google_maps_api_key: str = ""

    # Paystack
    paystack_secret_key: str = ""
    paystack_public_key: str = ""
    paystack_base_url: str = "https://api.paystack.co"
    # Paystack insists on an email for every charge and emails receipts to it. A customer who signed up by phone has
    # none, so they get <phone>@<this domain>: it MUST be a domain we own, or their payment receipts (phone number,
    # amount) would go to a stranger's mail server.
    paystack_fallback_email_domain: str = "qykagroceries.com"

    # Risk model defaults
    default_basket_cap_kobo: int = 500_000  # ₦5,000 for new/unverified users
    payment_window_minutes: int = 45
    # The job worker (app/jobs): how many rows one run of a clean-up job may
    # touch, and an optional dead-man's-switch URL it pings so an outside
    # monitor can tell if the worker has stopped.
    jobs_batch_size: int = 500
    # Run the background jobs inside the API rather than in a separate worker (see app/jobs/in_api.py).
    # Leave it off wherever `python -m app.jobs.worker` is running.
    jobs_in_api: bool = False
    # Optional: Expo's "enhanced push security" access token. Needed only if that's switched on in the Expo account.
    expo_access_token: str = ""
    jobs_heartbeat_url: str = ""

    # JIT transfer safety caps — the last line of defence with OTP disabled.
    # The rail executes whatever it's asked, so these bound a bug or a leaked key.
    max_transfer_naira: int = 100_000       # no single vendor transfer above this
    max_daily_transfers_naira: int = 500_000  # total outbound per day ceiling

    # SMS / WhatsApp / voice OTP delivery - all through Termii (one key, one
    # sender). Leave the key empty in dev/tests: codes are then returned as
    # `dev_otp` instead of being sent (see auth/otp_delivery.py).
    sms_api_key: str = ""
    sms_sender_id: str = "Qyka"
    sms_base_url: str = "https://api.ng.termii.com"
    # Fallback timing. The UI offers "WhatsApp" / "Call me" once this many
    # seconds have passed without the SMS being confirmed; the server refuses a
    # fresh code sooner than the cooldown so a stuck button can't run up SMS
    # cost or harass a number.
    otp_fallback_after_seconds: int = 45
    otp_resend_cooldown_seconds: int = 30
    # WhatsApp order updates through Meta's WhatsApp Cloud API (see
    # notifications/whatsapp.py and docs/whatsapp-setup.md). Leave the token
    # empty in dev/tests: nothing is sent and the SMS fallback applies as before.
    whatsapp_access_token: str = ""
    whatsapp_phone_number_id: str = ""
    # The Meta app's secret: Meta signs every webhook call with it.
    whatsapp_app_secret: str = ""
    # Any long random string; typed into Meta's webhook setup so it can check it's us.
    whatsapp_verify_token: str = ""
    whatsapp_api_version: str = "v21.0"
    whatsapp_base_url: str = "https://graph.facebook.com"
    # The approved utility template every order update is sent with, and its language.
    whatsapp_template: str = "qyka_order_update"
    whatsapp_template_language: str = "en"
    # Transactional email through Resend (resend.com). Leave the key empty in
    # dev/tests: email codes are then returned as `dev_otp` instead of being
    # sent (see auth/otp_delivery.py). `email_from` must be on a domain verified
    # in Resend; until then only "onboarding@resend.dev" works, and only to the
    # Resend account owner's own address.
    email_api_key: str = ""
    email_from: str = "Qyka <onboarding@resend.dev>"
    email_base_url: str = "https://api.resend.com"
    # The logo is built into every email (base64); this hosted copy is the backup
    # for mail apps that drop built-in images (Gmail, for one).
    email_logo_url: str = "https://qykagroceries.com/logo.png"

    # Google Sign-In — the OAuth Client ID from Google Cloud Console
    # (Credentials → OAuth client ID → Web application). Verifies ID tokens
    # from the frontend's Google Identity Services button; phone stays the
    # required primary ID (see auth/service.py::get_or_create_user).
    google_client_id: str = ""

    # Cloudinary cloud the browser uploads images to (same as the frontend's
    # NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME). Image links users send must be on
    # this account - see core/media.py.
    cloudinary_cloud_name: str = "giuw9zgz"
    # Server-side Cloudinary credentials, used ONLY to sign private KYC
    # uploads and to mint short-lived viewing links for admins (app/kyc).
    # Never sent to a client. Unset in development = KYC photos fall back to
    # the public chat preset with a loud warning; required in production.
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    # The Cloudinary account those credentials belong to. Identity documents
    # live in their own account, apart from the public site images and chat
    # photos above. Empty = use cloudinary_cloud_name.
    cloudinary_kyc_cloud_name: str = ""

    # Fernet key(s) that encrypt application forms at rest (NIN, address,
    # guarantors, bank details). Comma-separated: the FIRST encrypts, all are
    # tried when reading, so a key can be rotated without losing old forms.
    # Generate one with:
    #   python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    # Unset in development = a fixed, publicly-known dev key (with a warning);
    # required in production.
    kyc_encryption_key: str = ""

    # LiveKit (voice/video call prototype) — get these from your LiveKit
    # Cloud project. Token generation is local (HMAC-signed JWT); nothing
    # calls out to LiveKit until the frontend connects with the token.
    livekit_url: str = ""
    livekit_api_key: str = ""
    livekit_api_secret: str = ""

    @property
    def kyc_cloud_name(self) -> str:
        return self.cloudinary_kyc_cloud_name or self.cloudinary_cloud_name

    @property
    def is_production(self) -> bool:
        return self.environment == "production"

    @property
    def is_deployed(self) -> bool:
        """Running on a real, internet-facing host (production OR staging), as
        opposed to a developer's machine or a test run. Anything that would hand
        out access - the /dev helpers, choosing your own staff role at sign-up -
        is off wherever this is true. (Staging still returns sign-in codes and
        simulates transfers, because it runs on test keys and fake money.)"""
        return self.environment in ("production", "staging")

    def deployment_problems(self) -> list[str]:
        """Everything that makes this configuration unsafe to run as production
        or staging, all at once (so one failed deploy lists every fix, not one
        per attempt). Empty for development and tests, which may run on defaults."""
        if not self.is_deployed:
            return []
        prod = self.is_production
        bad: list[str] = []

        keys = [self.jwt_secret, *[k.strip() for k in self.jwt_previous_secrets.split(",") if k.strip()]]
        if any(k == _DEFAULT_JWT_SECRET for k in keys):
            bad.append("JWT_SECRET is still the publicly-known default placeholder: anyone could forge a sign-in")
        elif any(len(k) < 32 for k in keys):
            bad.append("JWT_SECRET (and any JWT_PREVIOUS_SECRETS) must each be at least 32 characters")
        if self.database_url == _DEFAULT_DATABASE_URL:
            bad.append("DATABASE_URL is still the local docker-compose default")
        origins = self.allowed_origins_list
        if not origins:
            bad.append("ALLOWED_ORIGINS must list the website's real address")
        elif any(o == "*" or not o.startswith("https://") or "localhost" in o or "127.0.0.1" in o for o in origins):
            bad.append("ALLOWED_ORIGINS must be https:// addresses only: no '*', no localhost")
        if self.debug:
            bad.append("DEBUG must be false (it logs every SQL statement)")
        for name, value in (
            ("KYC_ENCRYPTION_KEY", self.kyc_encryption_key),
            ("CLOUDINARY_API_KEY", self.cloudinary_api_key),
            ("CLOUDINARY_API_SECRET", self.cloudinary_api_secret),
        ):
            if not value.strip():
                bad.append(f"{name} is not set: identity documents and application forms can't be stored safely without it")
        if prod:
            if not self.paystack_secret_key.startswith("sk_live_"):
                bad.append("PAYSTACK_SECRET_KEY must be a live key (sk_live_...) in production")
            if not self.sms_api_key.strip():
                bad.append("SMS_API_KEY is not set: nobody could receive a sign-in code")
            if not self.email_api_key.strip():
                bad.append("EMAIL_API_KEY is not set: email sign-in codes and receipts can't be sent")
            if self.docs_enabled:
                bad.append("DOCS_ENABLED must be false (the interactive API docs list every endpoint)")
        return bad

    @model_validator(mode="after")
    def _refuse_unsafe_deployment(self) -> "Settings":
        """Fail closed: a deployed server with an unsafe configuration doesn't
        start. A silent fallback to a default is invisible until someone
        exploits it; a crash on startup is loud and gets fixed immediately."""
        problems = self.deployment_problems()
        if problems:
            raise RuntimeError(
                f"Refusing to start in {self.environment}: this configuration isn't safe. Fix:\n"
                + "\n".join(f" - {p}" for p in problems)
            )
        return self

settings = Settings()
