'use client';

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import PasswordInput from "@/components/ui/PasswordInput";

type Step =
  | { kind: "password" }
  | { kind: "code"; challenge: string; recovery: boolean }
  | { kind: "setup"; challenge: string; secret: string; otpauth: string }
  | { kind: "saved"; token: string; codes: string[] };

/** The authenticator app's QR code, drawn here from the otpauth link (it never leaves the browser). */
function Qr({ value }: { value: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(value, { margin: 1, width: 220, color: { dark: "#1A1A1A", light: "#FFFFFF" } }).then(setSrc).catch(() => setSrc(""));
  }, [value]);
  // A data: URL made in the browser: next/image has nothing to optimise here.
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="QR code to add Qyka Admin to your authenticator app" width={220} height={220} className="rounded-xl border border-line" /> : <div className="h-[220px] w-[220px] rounded-xl bg-sunken" />;
}

// Separate from the shared customer/agent Login screen on purpose: admins
// sign in with email+password, never phone/OTP (see backend/app/admin/routes.py),
// then a code from an authenticator app. First time, they set the app up here.
function AdminLogin({ onLoggedIn }: any) {
  const [step, setStep] = useState<Step>({ kind: "password" });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // What the server says next: signed in, or the 2FA step to do.
  function next(data: any) {
    setCode("");
    if (data.access_token && data.recovery_codes) return setStep({ kind: "saved", token: data.access_token, codes: data.recovery_codes });
    if (data.access_token) return onLoggedIn(data.access_token);
    if (data.two_factor === "setup") return setStep({ kind: "setup", challenge: data.challenge, secret: data.secret, otpauth: data.otpauth_url });
    setStep({ kind: "code", challenge: data.challenge, recovery: false });
  }

  async function signIn(e: any) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      next(await api.adminLogin(email, password));
    } catch {
      setError("Invalid email or password.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: any) {
    e.preventDefault();
    if (step.kind !== "code" && step.kind !== "setup") return;
    setError("");
    setBusy(true);
    try {
      next(await api.adminVerify(step.challenge, code.trim()));
    } catch (err: any) {
      // A timed-out challenge means starting again from the password.
      if (String(err?.message || "").startsWith("401")) setStep({ kind: "password" });
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  if (step.kind === "saved") {
    return (
      <div className="flex w-full max-w-sm flex-col gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink">Save your recovery codes</h1>
          <p className="mt-1 text-sm text-ink/60">
            If you lose your phone, each of these lets you sign in once instead of a code from the app. Keep them somewhere safe,
            like a password manager. They won&apos;t be shown again.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2 rounded-xl bg-sunken p-4 font-mono text-sm text-ink">
          {step.codes.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <Button
          variant="neutral"
          onClick={async () => {
            await navigator.clipboard?.writeText(step.codes.join("\n")).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? "Copied" : "Copy codes"}
        </Button>
        <Button fullWidth onClick={() => onLoggedIn(step.token)}>I&apos;ve saved them, continue</Button>
      </div>
    );
  }

  if (step.kind === "setup" || step.kind === "code") {
    const setup = step.kind === "setup";
    const recovery = step.kind === "code" && step.recovery;
    return (
      <form onSubmit={verify} className="flex w-full max-w-sm flex-col gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink">{setup ? "Set up two-factor sign-in" : recovery ? "Use a recovery code" : "Enter your code"}</h1>
          <p className="mt-1 text-sm text-ink/60">
            {setup
              ? "Every admin signs in with a code from an authenticator app as well as their password. Scan this with Google Authenticator, Microsoft Authenticator or Authy, then enter the 6-digit code it shows."
              : recovery
                ? "Enter one of the recovery codes you saved when you set up two-factor sign-in. Each works once."
                : "Open your authenticator app and enter the 6-digit code for Qyka Admin."}
          </p>
        </div>
        {setup && (
          <div className="flex flex-col items-center gap-2">
            <Qr value={step.otpauth} />
            <p className="text-center text-xs text-ink/60">Can&apos;t scan? Enter this key in the app:</p>
            <code className="select-all break-all rounded-lg bg-sunken px-3 py-1.5 text-center font-mono text-sm text-ink">{step.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          </div>
        )}
        <Input
          inputMode={recovery ? "text" : "numeric"}
          autoComplete="one-time-code"
          placeholder={recovery ? "xxxx-xxxx" : "6-digit code"}
          value={code}
          onChange={(e: any) => setCode(recovery ? e.target.value : e.target.value.replace(/\D/g, "").slice(0, 6))}
          autoFocus
          required
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" fullWidth busy={busy} disabled={recovery ? code.trim().length < 8 : code.length !== 6}>
          {setup ? "Turn on and sign in" : "Sign in"}
        </Button>
        <div className="flex justify-between text-sm">
          <button type="button" className="font-semibold text-ink/60 hover:text-ink" onClick={() => { setStep({ kind: "password" }); setError(""); }}>
            Back
          </button>
          {step.kind === "code" && (
            <button
              type="button"
              className="font-semibold text-brand-orange-dark hover:underline"
              onClick={() => { setStep({ ...step, recovery: !step.recovery }); setCode(""); setError(""); }}
            >
              {recovery ? "Use the app instead" : "Lost your phone?"}
            </button>
          )}
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={signIn} className="flex w-full max-w-sm flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold text-ink">Admin sign in</h1>
        <p className="mt-1 text-sm text-ink/60">Restricted to Qyka admin accounts.</p>
      </div>
      <Input
        type="email"
        placeholder="Email"
        autoComplete="username"
        value={email}
        onChange={(e: any) => setEmail(e.target.value)}
        required
      />
      <PasswordInput
        placeholder="Password"
        autoComplete="current-password"
        value={password}
        onChange={(e: any) => setPassword(e.target.value)}
        required
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button type="submit" fullWidth busy={busy}>
        Sign in
      </Button>
    </form>
  );
}

export default AdminLogin;
