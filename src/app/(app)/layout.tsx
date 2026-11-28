import Link from "next/link";
import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { ImageShrinker } from "@/components/image-shrinker";
import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { can, type Module } from "@/lib/permissions";
import { settingsTabsFor } from "@/lib/settings-access";

const NAV: { href: string; label: string; module: Module }[] = [
  { href: "/", label: "Dashboard", module: "dashboard" },
  { href: "/leads", label: "Book New Lead", module: "leads" },
  { href: "/schedule", label: "Calendar", module: "scheduling" },
  { href: "/calendar", label: "Assign Sales Appointment", module: "scheduling" },
  { href: "/pipeline", label: "Sales pipeline", module: "pipeline" },
  { href: "/production", label: "Production Pipeline", module: "production" },
  { href: "/jobs", label: "Jobs", module: "production" },
  { href: "/customers", label: "Customers", module: "customers" },
  { href: "/quotes", label: "Quotes", module: "quotes" },
  { href: "/contracts", label: "Contracts", module: "contracts" },
  { href: "/invoices", label: "Invoices", module: "financials" },
  { href: "/crew", label: "My jobs", module: "projects" },
  { href: "/settings", label: "Settings", module: "settings" },
];

async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/account/password");
  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <Suspense><NavProgress /></Suspense>
      <ImageShrinker />
      <aside className="md:w-56 md:min-h-screen bg-slate-900 text-slate-200 flex md:flex-col">
        <div className="px-4 py-4 font-bold text-white hidden md:block">Ryze CRM</div>
        <nav className="flex md:flex-col gap-1 px-2 py-2 overflow-x-auto">
          {NAV.filter((n) => (n.href === "/settings" ? settingsTabsFor(session.perms).length > 0
            : n.href === "/crew" ? can(session.perms, "projects") && (!!session.user.crewMember || session.user.role.key === "installer")
            : can(session.perms, n.module))).map((n) => (
            <Link key={n.href} href={n.href} className="px-3 py-2 rounded-md hover:bg-slate-800 whitespace-nowrap text-sm">{n.label}</Link>
          ))}
        </nav>
        <form action={logout} className="mt-auto px-4 py-4 text-sm hidden md:block">
          <Link href="/account" className="block text-slate-300 hover:text-white" title="My account">{session.user.name}</Link>
          <p className="text-slate-500 text-xs">{session.user.role.name}</p>
          <button className="mt-2 text-slate-300 hover:text-white">Sign out</button>
        </form>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-8">{children}</main>
    </div>
  );
}
