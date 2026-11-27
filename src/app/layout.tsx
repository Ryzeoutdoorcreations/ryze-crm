import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Ryze CRM", description: "Ryze Outdoor Creations CRM" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="antialiased text-slate-800">{children}</body>
    </html>
  );
}
