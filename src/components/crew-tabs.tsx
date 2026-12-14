import Link from "next/link";

/** List / Calendar switch at the top of a Field Crew's My jobs screens. */
export function CrewTabs({ active }: { active: "list" | "calendar" }) {
  const tab = (on: boolean) => `flex-1 rounded-md px-4 py-1.5 text-center text-sm font-medium ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`;
  return (
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold text-slate-900">My jobs</h1>
      <nav className="flex w-56 rounded-lg bg-slate-100 p-1" aria-label="My jobs view">
        <Link href="/crew" className={tab(active === "list")} aria-current={active === "list" ? "page" : undefined}>List</Link>
        <Link href="/crew/calendar" className={tab(active === "calendar")} aria-current={active === "calendar" ? "page" : undefined}>Calendar</Link>
      </nav>
    </div>
  );
}
