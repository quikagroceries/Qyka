import "./globals.css";
import { Bricolage_Grotesque, DM_Sans } from "next/font/google";
import { AuthProvider } from "@/components/auth/AuthProvider";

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

// The admin portal is private: no search listing, no social previews.
export const metadata = {
  title: { default: "Qyka Admin", template: "%s | Qyka Admin" },
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.png" },
};

// Applies the saved "reduce motion" preference (Settings → Appearance) to
// <html> before first paint. Mirrors applyPrefs() in Settings.tsx.
const PREFS_BOOT = `(function(){try{var p=JSON.parse(localStorage.getItem('qyka_prefs')||'{}');if(p.reduceMotion)document.documentElement.classList.add('reduce-motion');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFS_BOOT }} suppressHydrationWarning />
      </head>
      <body
        className={`${dmSans.variable} ${bricolage.variable} font-sans antialiased`}
        suppressHydrationWarning
      >
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
