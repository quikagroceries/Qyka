from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_JWT_SECRET = "change-me-in-production"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # App
    app_name: str = "Qyka Groceries"
    environment: str = "development"
    # Serve the interactive API docs (/docs, /redoc, /openapi.json). On by default;
    # set DOCS_ENABLED=false to hide them.
    docs_enabled: bool = True
    debug: bool = True

    # Database
    database_url: str = "postgresql+asyncpg://quika:quika@db:5432/quika"

    @field_validator("database_url")
    @classmethod
    def _async_driver(cls, v: str) -> str:
        """Hosts like Render hand out plain postgres:// / postgresql:// URLs;
        the app (and alembic) need the asyncpg driver spelled out."""
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+asyncpg://" + v[len(prefix):]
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

    # Admin bootstrap — on every startup, ensures a single admin account
    # exists with this email/password (role=admin). Leave both unset if you
    # don't need an auto-provisioned admin account. Admins sign in with
    # email+password only (POST /admin/login), never phone/OTP.
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None

    # CORS — comma-separated origins allowed to call this API. Defaults to
    # the local Vite dev server; a real deployment must set this to the
    # frontend's actual origin(s), or the browser will block every request.
    allowed_origins: str = "http://localhost:3003,http://localhost:3000,http://localhost:5173"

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

    # Risk model defaults
    default_basket_cap_kobo: int = 500_000  # ₦5,000 for new/unverified users
    payment_window_minutes: int = 45
    # The job worker (app/jobs): how many rows one run of a clean-up job may
    # touch, and an optional dead-man's-switch URL it pings so an outside
    # monitor can tell if the worker has stopped.
    jobs_batch_size: int = 500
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
    # WhatsApp Business API provider (e.g. 360dialog, Twilio) — add later.
    whatsapp_api_key: str = ""
    # Transactional email through Resend (resend.com). Leave the key empty in
    # dev/tests: email codes are then returned as `dev_otp` instead of being
    # sent (see auth/otp_delivery.py). `email_from` must be on a domain verified
    # in Resend; until then only "onboarding@resend.dev" works, and only to the
    # Resend account owner's own address.
    email_api_key: str = ""
    email_from: str = "Qyka <onboarding@resend.dev>"
    email_base_url: str = "https://api.resend.com"

    # Google Sign-In — the OAuth Client ID from Google Cloud Console
    # (Credentials → OAuth client ID → Web application). Verifies ID tokens
    # from the frontend's Google Identity Services button; phone stays the
    # required primary ID (see auth/service.py::get_or_create_user).
    google_client_id: str = ""

    # Cloudinary cloud the browser uploads images to (same as the frontend's
    # NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME). Image links users send must be on
    # this account - see core/media.py.
    cloudinary_cloud_name: str = "k19bfqog"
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

    @model_validator(mode="after")
    def _fail_closed_on_default_secret(self) -> "Settings":
        """Refuse to start in production with the publicly-known default secret.

        Whoever holds JWT_SECRET can forge a token for any user, including
        admin. A silent fallback to a known value is invisible until someone
        exploits it; a crash on startup is loud and gets fixed immediately.
        """
        if self.environment == "production" and self.jwt_secret == _DEFAULT_JWT_SECRET:
            raise RuntimeError(
                "JWT_SECRET is still the default placeholder. Refusing to "
                "start in production with a publicly-known signing secret — "
                "set a real JWT_SECRET in the environment."
            )
        if self.environment == "production":
            missing = [
                name for name, value in (
                    ("KYC_ENCRYPTION_KEY", self.kyc_encryption_key),
                    ("CLOUDINARY_API_KEY", self.cloudinary_api_key),
                    ("CLOUDINARY_API_SECRET", self.cloudinary_api_secret),
                ) if not value.strip()
            ]
            if missing:
                raise RuntimeError(
                    "Refusing to start in production without " + ", ".join(missing)
                    + ": identity documents and application forms can't be stored safely without them."
                )
        return self


settings = Settings()
