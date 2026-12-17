import type { Metadata } from "next";
import LegalPage from "@/components/marketing/legal/LegalPage";
import { NDPR } from "@/content/legal/ndpr";

export const metadata: Metadata = {
  title: "Data protection (NDPR)",
  description: "How Qyka follows the Nigeria Data Protection Act 2023, your rights over your data, and how to use them.",
  alternates: { canonical: "/legal/ndpr" },
};

export default function Page() {
  return <LegalPage doc={NDPR} />;
}
