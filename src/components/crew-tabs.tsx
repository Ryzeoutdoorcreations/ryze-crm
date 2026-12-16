import Link from "next/link";

/** List / Calendar (/ Invoices for subs) switch at the top of a Field Crew's My jobs screens. */
export function CrewTabs({ active, invoices = false }: { active: "list" | "calendar" | "invoices"; invoices?: boolean }) {
  const tab = (on: boolean) => `flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`;
  const tabs = [{ key: "list", href: "/crew", label: "List" }, { key: "calendar", href: "/crew/calendar", label: "Calendar" }, ...(invoices ? [{ key: "invoices", href: "/crew/invoices", label: "Invoices" }] : [])];
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold text-slate-900">{active === "invoices" ? "Invoices" : "My jobs"}</h1>
      <nav className={`flex rounded-lg bg-slate-100 p-1 ${invoices ? "w-full sm:w-72" : "w-56"}`} aria-label="My jobs view">
        {tabs.map((t) => <Link key={t.key} href={t.href} className={tab(active === t.key)} aria-current={active === t.key ? "page" : undefined}>{t.label}</Link>)}
      </nav>
    </div>
  );
}
