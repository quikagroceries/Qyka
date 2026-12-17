import { permanentRedirect } from "next/navigation";

// The pricing page is retired; what an order costs is told on the home page.
export default function PricingPage() {
  permanentRedirect("/");
}
