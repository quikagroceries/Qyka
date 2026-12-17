import "./globals.css";
import { Bagel_Fat_One, Bitter, Bricolage_Grotesque, Caveat, DM_Sans, Fraunces } from "next/font/google";
import { AuthProvider } from "@/components/auth/AuthProvider";
import LocaleSync from "@/components/marketing/LocaleSync";
import { CONTACT_EMAIL } from "@/lib/contact";
import ContentBoot from "@/components/marketing/ContentBoot";
import { fetchOverrides } from "@/lib/content";

// Logo wordmark only ("Qyka" / "Groceries" beside the mark in the expanded
// sidebar) - a decorative display face, never used for real UI text.
const bagelFatOne = Bagel_Fat_One({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  variable: "--font-bagel-fat-one",
});

// Body font — per the design-system spec extracted from the auth reference
// screen (2026-09-17): "bold, rounded sans-serif — geometric grotesk, think
// Poppins Bold, DM Sans Bold, or Quicksand Bold." Replaces IBM Plex Sans
// (which read more structured/technical than the spec's rounder, friendlier
// direction); Fraunces stays as the italic display serif.
const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-dm-sans",
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  display: "swap",
  variable: "--font-bricolage",
});

// Editorial display serif — marketing site only (see tailwind's font-serif
// token). Optical sizing + italic give the "bespoke" headline weight the
// grotesk alone can't; the app shell never uses it.
const fraunces = Fraunces({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  axes: ["opsz", "SOFT", "WONK"],
  display: "swap",
  variable: "--font-fraunces",
});

// Slab serif for the home page hero headline: sturdy, printed-sign letterforms.
const bitter = Bitter({
  subsets: ["latin"],
  weight: ["700", "800"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-bitter",
});

// Handwriting - the "Tell me when it's out" paper slips only, so they read as written by hand.
const caveat = Caveat({
  subsets: ["latin"],
  weight: ["500", "700"],
  display: "swap",
  variable: "--font-caveat",
});

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://qykagroceries.com"),
  title: {
    default: "Qyka Groceries — Real groceries, shopped for you",
    template: "%s | Qyka Groceries",
  },
  description:
    "A remote personal shopper for groceries — Nigerian open-air markets and supermarkets alike. Free-text lists, transfer payments, rider delivery.",
  keywords: [
    "grocery delivery Ibadan",
    "grocery delivery Lagos",
    "market shopping agent Nigeria",
    "buy foodstuff online Nigeria",
    "Bodija market online",
    "Mile 12 market delivery",
    "Balogun market shopping",
  ],
  icons: { icon: "/favicon.png" },
  openGraph: {
    title: "Qyka Groceries — Real groceries, shopped for you",
    description:
      "Real groceries, shopped for you — from open-air markets to supermarkets. Built for how Nigerian shopping actually works.",
    url: "https://qykagroceries.com",
    siteName: "Qyka Groceries",
    locale: "en_NG",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Qyka Groceries — Real groceries, shopped for you",
    description:
      "A remote personal shopper for groceries — Nigerian open-air markets and supermarkets alike.",
  },
};

// JSON-LD structured data
const ORGANIZATION_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Qyka Technologies Ltd",
  url: "https://qykagroceries.com",
  logo: "https://qykagroceries.com/favicon.png",
  sameAs: [
    "https://instagram.com/qykagroceries",
    "https://x.com/qykagroceries",
    "https://tiktok.com/@qykagroceries",
    "https://linkedin.com/company/qyka",
  ],
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "Customer Support",
    email: CONTACT_EMAIL,
    availableLanguage: ["English", "Yoruba", "Pidgin"],
  },
};

const WEBSITE_JSON_LD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Qyka Groceries",
  url: "https://qykagroceries.com",
  potentialAction: {
    "@type": "SearchAction",
    target: "https://qykagroceries.com/markets?q={search_term_string}",
    "query-input": "required name=search_term_string",
  },
};

// Applies the saved "reduce motion" preference (Settings → Appearance) to
// <html> before first paint. Mirrors applyPrefs() in Settings.tsx; kept
// tiny and dependency-free. Qyka is light-only (no theme to boot).
const THEME_BOOT = `(function(){try{var p=JSON.parse(localStorage.getItem('qyka_prefs')||'{}');if(p.reduceMotion)document.documentElement.classList.add('reduce-motion');}catch(e){}})();`;

export default async function RootLayout({ children }: any) {
  // Wording an owner has changed in Admin > Website text (empty if none, or if
  // the server can't be reached - the site then shows its shipped wording).
  const overrides = await fetchOverrides();
  return (
    <html lang="en-NG" suppressHydrationWarning>
      <head>
        {/* suppressHydrationWarning: some browser extensions (ad/privacy
            blockers) rewrite inline <script> tags in <head> before React
            hydrates, which otherwise trips the mismatch check here for a
            reason that has nothing to do with our markup. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} suppressHydrationWarning />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ORGANIZATION_JSON_LD) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(WEBSITE_JSON_LD) }}
        />
      </head>
      <body
        className={`${dmSans.variable} ${bricolage.variable} ${fraunces.variable} ${bitter.variable} ${bagelFatOne.variable} ${caveat.variable} font-sans antialiased`}
        suppressHydrationWarning
      >
        <ContentBoot overrides={overrides}>
          <LocaleSync />
          <AuthProvider>{children}</AuthProvider>
        </ContentBoot>
      </body>
    </html>
  );
}
