"use client";

import { useState } from "react";
import Link from "next/link";
import RequireAuth from "@/components/auth/RequireAuth";
import AuthShell from "@/components/auth/AuthShell";
import { useAuth } from "@/components/auth/AuthProvider";
import StoreButtons from "@/components/marketing/StoreButtons";
import { isLive } from "@/lib/appLinks";

/**
 * Where everyone lands after creating an account. The website only signs
 * people up; ordering, shopping and deliveries happen in the Qyka app.
 */
function Welcome() {
  const { user, handleLogout } = useAuth();
  const [soon, setSoon] = useState(false);
  const first = (user?.full_name || "").split(" ")[0];
  const live = isLive("qyka");

  return (
    <div className="space-y-6 text-center">
      <div className="text-5xl" aria-hidden="true">🎉</div>
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-extrabold text-ink">
          {first ? `You're all set, ${first}!` : "You're all set!"}
        </h1>
        <p className="text-ink/75">
          {live
            ? "Your Qyka account is ready. Get the app and sign in with the same number or email to start your first order."
            : "Your Qyka account is ready. The app is launching soon, and you'll sign in with the same number or email."}
        </p>
      </div>

      <StoreButtons app="qyka" onComingSoon={() => setSoon(true)} className="mx-auto justify-center" />

      {soon && (
        <p role="status" className="rounded-2xl bg-brand-orange/[0.12] px-4 py-3 text-sm text-ink/80">
          Coming soon. You&apos;re on the list, and we&apos;ll let you know the moment it&apos;s out.
        </p>
      )}

      <div className="flex flex-col items-center gap-2 pt-2 text-sm">
        <Link href="/" className="font-semibold text-brand-orange-dark underline underline-offset-4">
          Back to the Qyka website
        </Link>
        <button type="button" onClick={handleLogout} className="text-muted hover:text-ink">
          Sign out
        </button>
      </div>
    </div>
  );
}

export default function WelcomePage() {
  return (
    <RequireAuth>
      <AuthShell>
        <Welcome />
      </AuthShell>
    </RequireAuth>
  );
}
