import type { Metadata, Viewport } from "next";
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

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0f172a" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased text-slate-800">{children}</body>
    </html>
  );
}
