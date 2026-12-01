import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "My Ryze portal", robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#ffffff" };

/** Customer-facing: always the light look, even for a team member who uses dark mode. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="theme-light theme-light-page contents">{children}</div>;
}
