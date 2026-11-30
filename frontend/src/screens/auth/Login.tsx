'use client';

import { saveRefreshToken } from "@/lib/session";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import OtpInput from "@/components/auth/OtpInput";
import OtpResend from "@/components/auth/OtpResend";
import GoogleSignInButton, { GOOGLE_SIGN_IN_ENABLED } from "@/components/auth/GoogleSignInButton";
import WavyDivider from "@/components/ui/WavyDivider";
import Brand from "@/components/ui/Brand";

const isDev = process.env.NODE_ENV !== "production";

// Only meaningful for an identifier that has never signed up before - the
// backend only honors `role` on account CREATION (see auth/service.py's
// get_or_create_user), and only outside production. Picking a role for an
// identifier that already has an account is silently ignored server-side, so
// this is for spinning up a fresh test account per role, not for changing
// an existing one.
//
// No "Agent" option here on purpose: an AGENT-role user also needs a
// matching Agent record (assigned market, availability) that only the
// admin-approved agent_applications workflow creates - self-assigning the
// role here would produce a half-provisioned account that 404s the moment
// it tries to do anything agent-shaped (e.g. toggling duty). Get a real
// agent account by signing up as a customer, then applying from Settings -
// or, for instant test accounts, POST /dev/seed on the backend.

function SmsIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 5.5h16a1 1 0 011 1v10a1 1 0 01-1 1H8.5L4 21v-3.5H4a1 1 0 01-1-1v-10a1 1 0 011-1z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function looksLikeEmail(v: string) {
  return v.includes("@");
}

// Nigerian phone display formatting: "+234 801 234 5678" as the person
// types, whatever form they type it in (local 0801..., bare 801..., or
// already +234801...). This is purely cosmetic - the backend's
// normalize_phone (app/core/phone.py) already strips spaces/dashes/parens
// server-side, so there's no need to keep this in sync with it beyond both
// treating a leading "0" as the local-format marker.
function formatNigeriaPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) {
    digits = "234" + digits.slice(1);
  } else if (digits && !digits.startsWith("234") && !"234".startsWith(digits)) {
    // Not already typing (or having typed) "234" - e.g. they went straight
    // to the subscriber number ("801...") - so assume the country code.
    digits = "234" + digits;
  }
  if (!digits) return "";
  digits = digits.slice(0, 13); // "234" + up to 10 subscriber digits
  // Only the country-code digits actually typed so far - never padded ahead,
  // or the next real keystroke (appended to this formatted display, since
  // the input is controlled) would double up with the padding.
  const cc = digits.slice(0, 3);
  const national = digits.slice(3);
  const groups = [national.slice(0, 3), national.slice(3, 6), national.slice(6, 10)].filter(Boolean);
  return "+" + cc + (groups.length ? " " + groups.join(" ") : "");
}

// onLoggedIn is a function App passes in; we call it with the token on success.
function Login({ onLoggedIn }: any) {
  const router = useRouter();
  const [mode, setMode] = useState<"phone" | "email">("phone");
  const [phone, setPhone] = useState("+234");
  const [email, setEmail] = useState("");
  // Codes to a phone go by SMS (a call is offered if it doesn't arrive; see OtpResend).
  const channel = "sms" as const;
  const [otpSentKey, setOtpSentKey] = useState(0); // bumps on every send: restarts the fallback countdown
  const [fallbackAfter, setFallbackAfter] = useState(45);
  const [code, setCode] = useState("");
  const [step, setStep] = useState("identifier");
  const [devOtp, setDevOtp] = useState(""); // dev-only: show the code on screen
  const [sentChannel, setSentChannel] = useState<string>("");
  // When the current code expires (epoch ms), and a live clock reading to
  // count down against - both null until a code has actually been sent.
  const [expiresAt, setExpiresAt] = useState<any>(null);
  const [now, setNow] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const identifier = mode === "phone" ? phone : email;

  async function handleGoogleCredential(credential: string) {
    setError(""); setBusy(true);
    try {
      const data = await api.googleAuth(credential);
      localStorage.setItem("qyka_token", data.access_token);
      saveRefreshToken(data.refresh_token);
      onLoggedIn(data.access_token);
    } catch {
      setError("Google sign-in failed. Try again.");
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!expiresAt) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const remainingMs = expiresAt != null && now != null ? expiresAt - now : null;
  const codeExpired = remainingMs != null && remainingMs <= 0;

  function handleResent(data: any) {
    if (data?.dev_otp) setDevOtp(data.dev_otp);
    setSentChannel(data?.channel || sentChannel);
    setExpiresAt(data?.expires_in_seconds ? Date.now() + data.expires_in_seconds * 1000 : null);
    setFallbackAfter(data?.fallback_after_seconds ?? 45);
    setOtpSentKey((k) => k + 1);
    setCode("");
  }

  async function requestOtp() {
    setError(""); setBusy(true);
    try {
      const data = await api.requestOtp(identifier, mode === "phone" ? channel : undefined);
      if (data && data.dev_otp) setDevOtp(data.dev_otp);
      setSentChannel(data?.channel || (mode === "phone" ? channel : "email"));
      setExpiresAt(data && data.expires_in_seconds ? Date.now() + data.expires_in_seconds * 1000 : null);
      setFallbackAfter(data?.fallback_after_seconds ?? 45);
      setOtpSentKey((k) => k + 1);
      setCode("");
      setStep("code");
    } catch {
      setError(`Could not send a code. Check the ${mode === "phone" ? "number" : "email"} and the server.`);
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp() {
    setError(""); setBusy(true);
    try {
      const data = await api.verifyOtp(identifier, code);
      localStorage.setItem("qyka_token", data.access_token);
      saveRefreshToken(data.refresh_token);
      onLoggedIn(data.access_token); // tell App we're in
    } catch {
      setError("Wrong or expired code. Request a new one.");
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => router.back()}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M19 12H5M5 12l6-6M5 12l6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back
      </button>
      <Brand href={null} className="mb-4" />
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-orange">Welcome back</p>
      {/* `font-display` (Bricolage Grotesque) - this was `font-sans` (DM
          Sans, the body text font), so the page's main heading was set in
          plain body type instead of the display face every other header
          in the app uses. */}
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">
        Sign in to Qyka.
      </h1>
      <p className="mt-3 text-muted">
        Recycled-float grocery shopping, run by real market agents.
      </p>

      <div className="mt-6">
        {step === "identifier" && (
          <div className="space-y-3">
            {GOOGLE_SIGN_IN_ENABLED && (
              <>
                <GoogleSignInButton onCredential={handleGoogleCredential} />
                <div className="flex items-center gap-3 text-xs font-semibold uppercase tracking-wide text-faint">
                  <span className="flex-1 border-t border-dashed border-line-strong" />
                  or
                  <span className="flex-1 border-t border-dashed border-line-strong" />
                </div>
              </>
            )}

            {mode === "phone" ? (
              <Input
                type="tel"
                placeholder="+234..."
                value={phone}
                onChange={(e) => setPhone(formatNigeriaPhone(e.target.value))}
              />
            ) : (
              <Input
                type="email"
                placeholder="you@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}

            <button
              type="button"
              onClick={() => setMode(mode === "phone" ? "email" : "phone")}
              className="text-sm font-semibold text-brand-orange hover:underline"
            >
              {mode === "phone" ? "Use email instead?" : "Use phone instead?"}
            </button>

            <Button
              onClick={requestOtp}
              busy={busy}
              disabled={!identifier.trim() || (mode === "email" && !looksLikeEmail(email))}
              fullWidth
            >
              Send code
            </Button>
          </div>
        )}

        {step === "code" && (
          <div className="space-y-3">
            <p className="text-muted">
              Enter the code sent via {sentChannel === "email" ? "email" : sentChannel === "voice" ? "phone call" : "SMS"} to{" "}
              <span className="font-semibold text-ink">{identifier}</span>.
            </p>
            {devOtp && (
              <p className="text-sm text-muted">
                Dev code: <b className="text-ink">{devOtp}</b>
              </p>
            )}
            {remainingMs != null && (
              <p className={"text-sm font-semibold " + (codeExpired ? "text-red-600" : "text-muted")}>
                {codeExpired
                  ? "Code expired — request a new one."
                  : `Code expires in ${formatRemaining(remainingMs)}`}
              </p>
            )}
            <OtpInput value={code} onChange={setCode} autoFocus />
            {mode === "phone" && (
              <OtpResend
                identifier={identifier}
                sentChannel={sentChannel}
                sentKey={otpSentKey}
                fallbackAfterSeconds={fallbackAfter}
                onSent={handleResent}
              />
            )}
            <Button onClick={verifyOtp} busy={busy} disabled={code.length !== 6} fullWidth>
              Verify
            </Button>
            <Button
              variant="neutral"
              onClick={() => { setStep("identifier"); setExpiresAt(null); setDevOtp(""); }}
              fullWidth
            >
              Use a different {mode === "phone" ? "number" : "email"}
            </Button>
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>
        )}
      </div>
    </div>
  );
}

export default Login;
