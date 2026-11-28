import Link from "next/link";
import { Suspense } from "react";
import { NavProgress } from "@/components/nav-progress";
import { redirect } from "next/navigation";
import { getSession, destroySession } from "@/lib/auth";
import { can, type Module } from "@/lib/permissions";

const NAV: { href: string; label: string; module: Module }[] = [
  { href: "/", label: "Dashboard", module: "dashboard" },
  { href: "/leads", label: "Leads", module: "leads" },
  { href: "/schedule", label: "Calendar", module: "scheduling" },
  { href: "/calendar", label: "Appointments", module: "scheduling" },
  { href: "/pipeline", label: "Sales pipeline", module: "pipeline" },
  { href: "/production", label: "Production", module: "production" },
  { href: "/customers", label: "Customers", module: "customers" },
  { href: "/quotes", label: "Quotes", module: "quotes" },
  { href: "/contracts", label: "Contracts", module: "contracts" },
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
  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <Suspense><NavProgress /></Suspense>
      <aside className="md:w-56 md:min-h-screen bg-slate-900 text-slate-200 flex md:flex-col">
        <div className="px-4 py-4 font-bold text-white hidden md:block">Ryze CRM</div>
        <nav className="flex md:flex-col gap-1 px-2 py-2 overflow-x-auto">
          {NAV.filter((n) => can(session.perms, n.module)).map((n) => (
            <Link key={n.href} href={n.href} className="px-3 py-2 rounded-md hover:bg-slate-800 whitespace-nowrap text-sm">{n.label}</Link>
          ))}
        </nav>
        <form action={logout} className="mt-auto px-4 py-4 text-sm hidden md:block">
          <p className="text-slate-400">{session.user.name}</p>
          <p className="text-slate-500 text-xs">{session.user.role.name}</p>
          <button className="mt-2 text-slate-300 hover:text-white">Sign out</button>
        </form>
      </aside>
      <main className="flex-1 min-w-0 p-4 md:p-8">{children}</main>
    </div>
  );
}
