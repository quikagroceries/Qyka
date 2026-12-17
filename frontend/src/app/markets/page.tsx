import { permanentRedirect } from "next/navigation";

// The markets directory page is retired: the markets live on the home page now.
export default function MarketsPage() {
  permanentRedirect("/#markets");
}
