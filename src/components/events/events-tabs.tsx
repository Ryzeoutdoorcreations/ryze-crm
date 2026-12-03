import Link from "next/link";
import { can, type PermissionMap } from "@/lib/permissions";

/** The tabs across the top of the Events area. */
export function EventsTabs({ perms, on, onTeam }: { perms: PermissionMap; on: "events" | "slots" | "directory" | "calendar" | "team" | "me"; onTeam: boolean }) {
  const tabs = [
    { key: "events", href: "/events", label: "Events", show: true },
    { key: "slots", href: "/slots", label: "Open slots", show: true },
    { key: "directory", href: "/events/directory", label: "Directory", show: can(perms, "events_directory") },
    { key: "calendar", href: "/events/calendar", label: "Calendar", show: true },
    { key: "team", href: "/events/team", label: can(perms, "events", "approve") ? "Team & pay" : "Team", show: can(perms, "events", "edit") },
    { key: "me", href: "/events/me", label: "My hours", show: onTeam },
  ].filter((t) => t.show);
  return (
    <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 [scrollbar-width:none] md:mx-0 md:px-0">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} data-tour={t.key === "me" ? "my-hours" : undefined} className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${on === t.key ? "border-violet-700 font-semibold text-violet-800" : "border-transparent text-slate-600 hover:text-slate-900"}`}>{t.label}</Link>
      ))}
    </nav>
  );
}
