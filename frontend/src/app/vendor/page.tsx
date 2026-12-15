"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import AuthShell from "@/components/auth/AuthShell";
import { useAuth } from "@/components/auth/AuthProvider";
import VendorDashboard from "@/screens/vendor/VendorDashboard";

/** Market vendors: sign in with the phone number on your stall (an SMS code), then keep your prices. */
export default function VendorPage() {
  const { token, user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && (!token || !user)) router.replace("/login?next=/vendor");
  }, [loading, token, user, router]);

  if (loading || !token || !user) return null;
  return (
    <AuthShell>
      <VendorDashboard />
    </AuthShell>
  );
}
