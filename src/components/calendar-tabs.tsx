import Link from "next/link";

/** The Sales / Production switch at the top of the Calendar. */
export function CalendarTabs({ active, sales, production }: { active: "sales" | "production"; sales: boolean; production: boolean }) {
  if (!sales || !production) return null;
  const tab = (on: boolean) => `rounded-md px-4 py-1.5 text-sm font-medium ${on ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`;
  return (
    <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
      <Link href="/schedule?sales=1" className={tab(active === "sales")}>Sales appointments</Link>
      <Link href="/production/calendar" className={tab(active === "production")}>Production jobs</Link>
    </div>
  );
}
