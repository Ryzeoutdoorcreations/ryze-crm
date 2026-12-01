import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import { THEME_COOKIE, asTheme, themeClass } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "RyzeOS", template: "%s · RyzeOS" },
  description: "Ryze Outdoor Creations: leads, sales, production and money in one place.",
  applicationName: "RyzeOS",
  // Added to the home screen on an iPhone or iPad, it opens full screen like an app.
  appleWebApp: { capable: true, title: "RyzeOS", statusBarStyle: "black-translucent" },
  // Private staff app: never in search results.
  robots: { index: false, follow: false },
  // Google Search Console ownership check. Paste the code Google gives into the Netlify env var GOOGLE_SITE_VERIFICATION.
  ...(process.env.GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } } : {}),
};

const IN_APP = /RyzeOSApp\//;

/** In the iPhone/iPad app (its user agent ends in RyzeOSApp/1) the page is locked to the screen width, like a real app:
 *  no pinch zoom, and no zooming in when a text box is tapped, which left the screen zoomed and loose. */
export async function generateViewport(): Promise<Viewport> {
  const app = IN_APP.test((await headers()).get("user-agent") ?? "");
  return { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0f172a", ...(app ? { maximumScale: 1, userScalable: false } : {}) };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const app = IN_APP.test((await headers()).get("user-agent") ?? "");
  // Dark mode: chosen per person (My account or the More menu); the cookie makes the first paint the right colors.
  const theme = themeClass(asTheme((await cookies()).get(THEME_COOKIE)?.value));
  return (
    <html lang="en" className={[app ? "in-app" : "", theme].filter(Boolean).join(" ") || undefined} suppressHydrationWarning>
      <body className="antialiased text-slate-800">{children}</body>
    </html>
  );
}
