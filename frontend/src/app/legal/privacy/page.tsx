import type { Metadata } from "next";
import LegalPage from "@/components/marketing/legal/LegalPage";
import { PRIVACY } from "@/content/legal/privacy";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Qyka collects, why, who sees it, where it's stored and how long it's kept, in plain words.",
  alternates: { canonical: "/legal/privacy" },
};

export default function Page() {
  return <LegalPage doc={PRIVACY} />;
}
