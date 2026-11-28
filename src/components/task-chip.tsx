import Link from "next/link";
import { ymd } from "@/lib/day-map";
import type { CalendarTask } from "@/lib/tasks";
import { toggleTaskAction } from "@/app/(app)/tasks/actions";

const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" }).replace(":00", "").replace(" AM", "a").replace(" PM", "p");

/** A task on a calendar day: tick box to complete, title, and client link. Overdue ones are red. */
export function TaskChip({ t, me, linkCustomers }: { t: CalendarTask; me: string; linkCustomers: boolean }) {
  const overdue = !t.completedAt && ymd(t.dueAt) < ymd(new Date());
  const people = [t.createdBy, ...t.assignees.map((a) => a.user)].filter((u, i, a) => a.findIndex((x) => x.id === u.id) === i && u.id !== me).map((u) => u.name);
  const tip = [t.title, t.customer?.displayName, people.length ? `with ${people.join(", ")}` : "", overdue ? `overdue since ${t.dueAt.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" })}` : "", t.notes ?? ""].filter(Boolean).join("\n");
  return (
    <div title={tip} className={`flex items-start gap-1 rounded border px-1 py-0.5 text-[11px] leading-tight ${t.completedAt ? "border-slate-200 bg-slate-50 text-slate-400" : overdue ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-950"}`}>
      <form action={toggleTaskAction} className="shrink-0"><input type="hidden" name="taskId" value={t.id} /><input type="hidden" name="done" value={t.completedAt ? "0" : "1"} />
        <button aria-label={t.completedAt ? "Mark not done" : "Mark done"} className={`mt-px flex h-3 w-3 items-center justify-center rounded-sm border text-[8px] ${t.completedAt ? "border-green-600 bg-green-600 text-white" : "border-current bg-white"}`}>{t.completedAt ? "✓" : ""}</button></form>
      <span className={`min-w-0 ${t.completedAt ? "line-through" : ""}`}>
        <span className="block truncate font-medium">{t.hasTime ? `${time(t.dueAt)} ` : ""}{t.title}</span>
        {t.customer && (linkCustomers ? <Link href={`/customers/${t.customer.id}`} className="block truncate opacity-80 hover:underline">{t.customer.displayName}</Link> : <span className="block truncate opacity-80">{t.customer.displayName}</span>)}
      </span>
    </div>
  );
}
