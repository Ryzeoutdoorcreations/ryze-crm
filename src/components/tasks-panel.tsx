import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { addDays, azMidnight, ymd } from "@/lib/day-map";
import { mineWhere, taskWhen } from "@/lib/tasks";
import { TaskForm } from "./task-form";
import { deleteTaskAction, toggleTaskAction } from "@/app/(app)/tasks/actions";

/**
 * Tasks on the Calendar (and on a client page when customerId is given): overdue, today and the next two weeks,
 * plus anything done in the last day so a tick can be undone. Own-records-only roles always see just their own.
 */
export async function TasksPanel({ everyone, toggleHref, customer }: { everyone?: boolean; toggleHref?: (all: boolean) => string; customer?: { id: string; name: string } }) {
  const s = await getSession();
  if (!s) return null;
  const today = ymd(new Date());
  const showAll = !!everyone && !s.user.role.ownRecordsOnly;
  const scope: Prisma.TaskWhereInput = customer ? { customerId: customer.id, ...(s.user.role.ownRecordsOnly ? mineWhere(s.user.id) : {}) } : showAll ? {} : mineWhere(s.user.id);
  const [tasks, team] = await Promise.all([
    db.task.findMany({ where: { AND: [scope], OR: [{ completedAt: null, dueAt: { lt: azMidnight(addDays(today, customer ? 365 : 15)) } }, { completedAt: { gte: new Date(Date.now() - 86_400_000) } }] },
      orderBy: [{ completedAt: { sort: "desc", nulls: "first" } }, { dueAt: "asc" }], take: 100,
      include: { customer: { select: { id: true, displayName: true } }, createdBy: { select: { id: true, name: true } }, assignees: { include: { user: { select: { id: true, name: true } } } } } }),
    db.user.findMany({ where: { deletedAt: null, active: true, role: { key: { notIn: ["installer", "pergola_installer"] } } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const open = tasks.filter((t) => !t.completedAt);
  const groups: [string, typeof tasks][] = [
    ["Overdue", open.filter((t) => ymd(t.dueAt) < today)],
    ["Today", open.filter((t) => ymd(t.dueAt) === today)],
    ["Coming up", open.filter((t) => ymd(t.dueAt) > today)],
    ["Done", tasks.filter((t) => t.completedAt)],
  ];
  const urgent = groups[0][1].length + groups[1][1].length;
  const linkCustomers = can(s.perms, "customers");
  return (
    <details open={(!!customer && open.length > 0) || urgent > 0} className="group rounded-xl border border-slate-200 bg-white p-4">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 font-semibold text-slate-900">
        <span className="text-slate-400 transition-transform group-open:rotate-90">▶</span>Tasks
        <span className="text-sm font-normal text-slate-500">{open.length} open{groups[0][1].length ? <span className="text-red-700"> · {groups[0][1].length} overdue</span> : ""}</span>
        {toggleHref && !s.user.role.ownRecordsOnly && (
          <span className="ml-auto flex gap-1 text-xs font-normal">
            <Link href={toggleHref(false)} className={`rounded-full border px-2.5 py-0.5 ${showAll ? "border-slate-300" : "border-slate-900 bg-slate-900 text-white"}`}>Mine</Link>
            <Link href={toggleHref(true)} className={`rounded-full border px-2.5 py-0.5 ${showAll ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300"}`}>Everyone</Link>
          </span>
        )}
      </summary>
      <div className="mt-3 space-y-3">
        <TaskForm team={team} today={today} me={s.user.id} fixedCustomer={customer ? { id: customer.id, name: customer.name, where: "" } : undefined} />
        {groups.map(([label, list]) => list.length > 0 && (
          <div key={label}>
            <p className={`mb-1 text-xs font-medium uppercase tracking-wide ${label === "Overdue" ? "text-red-700" : "text-slate-500"}`}>{label}</p>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
              {list.map((t) => {
                const others = [t.createdBy, ...t.assignees.map((a) => a.user)].filter((u, i, a) => a.findIndex((x) => x.id === u.id) === i && u.id !== s.user.id);
                const mineToDelete = !s.user.role.ownRecordsOnly || t.createdById === s.user.id;
                return (
                  <li key={t.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                    <form action={toggleTaskAction} className="pt-0.5"><input type="hidden" name="taskId" value={t.id} /><input type="hidden" name="done" value={t.completedAt ? "0" : "1"} />
                      <button aria-label={t.completedAt ? "Mark not done" : "Mark done"} className={`flex h-5 w-5 items-center justify-center rounded border text-xs ${t.completedAt ? "border-green-600 bg-green-600 text-white" : "border-slate-400 hover:border-violet-600"}`}>{t.completedAt ? "✓" : ""}</button></form>
                    <div className="min-w-0 grow">
                      <p className={`font-medium ${t.completedAt ? "text-slate-400 line-through" : "text-slate-900"}`}>{t.title}</p>
                      <p className="text-xs text-slate-500">
                        <span className={!t.completedAt && ymd(t.dueAt) < today ? "text-red-700" : ""}>{taskWhen(t.dueAt, t.hasTime)}</span>
                        {t.customer && !customer && <> · {linkCustomers ? <Link href={`/customers/${t.customer.id}`} className="text-violet-700 hover:underline">{t.customer.displayName}</Link> : t.customer.displayName}</>}
                        {others.length > 0 && <> · with {others.map((u) => u.name).join(", ")}</>}
                        {t.createdById !== s.user.id && <> · from {t.createdBy.name}</>}
                      </p>
                      {t.notes && <p className="mt-0.5 whitespace-pre-wrap text-xs text-slate-600">{t.notes}</p>}
                    </div>
                    {mineToDelete && <form action={deleteTaskAction}><input type="hidden" name="taskId" value={t.id} />
                      <button aria-label="Delete task" title="Delete" className="text-slate-300 hover:text-red-600">✕</button></form>}
                  </li>);
              })}
            </ul>
          </div>
        ))}
        {!tasks.length && <p className="text-sm text-slate-500">No tasks yet.</p>}
      </div>
    </details>
  );
}
