"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";

/**
 * The bare address. A signed-in admin goes straight to the dashboard; anyone
 * else sees a blank holding page. Signed-out visitors are sent here (not to a
 * login form) so the portal never reveals where its hidden sign-in page lives.
 */
export default function Home() {
  const { token, user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && token && (user?.role || "").toUpperCase() === "ADMIN") router.replace("/admin");
  }, [loading, token, user, router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas">
      <img src="/logo.png" alt="Qyka" className="h-10 w-auto opacity-60" />
    </main>
  );
}
