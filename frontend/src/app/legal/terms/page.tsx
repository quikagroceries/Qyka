import type { Metadata } from "next";
import LegalPage from "@/components/marketing/legal/LegalPage";
import { TERMS } from "@/content/legal/terms";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for shopping and earning with Qyka: paying upfront, fees, refunds, cancelling, delivery and what to do if something goes wrong.",
  alternates: { canonical: "/legal/terms" },
};

export default function Page() {
  return <LegalPage doc={TERMS} />;
}
