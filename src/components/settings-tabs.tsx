"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export const SETTINGS_TABS = [
  { href: "/settings/users", label: "Users" },
  { href: "/settings/roles", label: "Roles & permissions" },
  { href: "/settings/price-book", label: "Price book" },
  { href: "/settings/selections", label: "Colors & materials" },
  { href: "/settings/presentation", label: "Presentation" },
  { href: "/settings/crews", label: "Crews" },
  { href: "/settings/vendors", label: "Vendors & materials" },
  { href: "/settings/checklist", label: "Project checklist" },
  { href: "/settings/warranty", label: "Warranty" },
  { href: "/settings/events", label: "Events" },
  { href: "/settings/automations", label: "Automations" },
  { href: "/settings/integrations", label: "Integrations" },
  { href: "/settings/ai", label: "AI assistant" },
  { href: "/settings/contracts", label: "Contract terms" },
  { href: "/settings/import", label: "Import from Jobber" },
  { href: "/settings/backup", label: "Backup" },
];

export function SettingsTabs({ allowed }: { allowed: string[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 overflow-x-auto border-b border-slate-200">
      {SETTINGS_TABS.filter((t) => allowed.includes(t.href)).map((t) => {
        const on = path.startsWith(t.href);
        return <Link key={t.href} href={t.href} className={`whitespace-nowrap px-3 py-2 text-sm -mb-px border-b-2 ${on ? "border-violet-700 text-violet-800 font-medium" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{t.label}</Link>;
      })}
    </nav>
  );
}
