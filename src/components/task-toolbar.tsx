import Link from "next/link";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { ymd } from "@/lib/day-map";
import { TaskForm } from "./task-form";

/** "+ New task" plus the Mine / Everyone switch, for the calendar toolbars. */
export async function TaskToolbar({ everyone, toggleHref, hideNew = false }: { everyone: boolean; toggleHref: (all: boolean) => string; hideNew?: boolean }) {
  const s = await getSession();
  if (!s) return null;
  const team = hideNew ? [] : await db.user.findMany({ where: { deletedAt: null, active: true, role: { key: { notIn: ["installer", "pergola_installer"] } } }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const pill = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white"}`;
  return (
    <div className="flex flex-wrap items-start gap-2">
      {!s.user.role.ownRecordsOnly && (
        <span className="flex items-center gap-1 pt-1 text-xs text-slate-500">Tasks:
          <Link href={toggleHref(false)} className={pill(!everyone)}>Mine</Link><Link href={toggleHref(true)} className={pill(everyone)}>Everyone</Link></span>
      )}
      {!hideNew && <TaskForm team={team} today={ymd(new Date())} me={s.user.id} />}
    </div>
  );
}
