import Link from "next/link";
import { db } from "@/lib/db";
import { ALERTS, ALERT_GROUPS, alertOptions, choiceFor, defaultChoice } from "@/lib/alert-types";
import { alertRoleConfig } from "@/lib/notifications";
import { requireNotificationsAdmin, resetRoleNotifications, saveRoleNotifications } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Settings › Notifications (David 2026-12-10): pick a role, then choose which 🔔/phone notifications come through for it.
 * Catalog and meaning of each choice: src/lib/alert-types.ts. Applied when sending: routeAlert() in src/lib/notifications.ts.
 */
export default async function NotificationsSettingsPage({ searchParams }: { searchParams: Promise<{ role?: string; ok?: string; error?: string }> }) {
  const { canEdit } = await requireNotificationsAdmin();
  const sp = await searchParams;
  const [roles, cfg] = await Promise.all([
    db.role.findMany({ orderBy: { name: "asc" }, select: { key: true, name: true, _count: { select: { users: { where: { active: true, deletedAt: null } } } } } }),
    alertRoleConfig(),
  ]);
  const role = roles.find((r) => r.key === sp.role) ?? roles.find((r) => r.key === "general_manager") ?? roles[0];
  const changed = role ? ALERTS.filter((a) => cfg[a.key]?.[role.key] !== undefined).length : 0;

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
        <p className="text-sm text-slate-600">Pick a role, then choose which notifications come through for everyone with that role.
          A notification shows in the 🔔 and on their phone or iPad. Team chat and customer texts aren&apos;t listed here because they have their own counters.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Role">
        {roles.map((r) => (
          <Link key={r.key} href={`/settings/notifications?role=${r.key}`} role="tab" aria-selected={r.key === role?.key}
            className={`rounded-full border px-3 py-1.5 text-sm ${r.key === role?.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-800"}`}>
            {r.name} <span className="opacity-60">{r._count.users}</span>
          </Link>
        ))}
      </div>

      {role && (
        <form key={role.key} action={saveRoleNotifications} className="space-y-4">
          <input type="hidden" name="role" value={role.key} />
          <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950">
            <p><b>What the choices mean for {role.name}:</b></p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li><b>On / All</b>: everyone with this role gets every one.</li>
              <li><b>Only theirs</b>: only the ones about them (their quote, their customer, their job).</li>
              <li><b>Off</b>: nobody with this role gets it.</li>
            </ul>
            {changed > 0 && <p className="mt-1">{changed} {changed === 1 ? "notification is" : "notifications are"} changed from normal for this role (marked •).</p>}
          </div>

          <fieldset disabled={!canEdit} className="min-w-0 space-y-4">
            {ALERT_GROUPS.map((g) => {
              const list = ALERTS.filter((a) => a.group === g);
              return (
                <section key={g} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <h2 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700">{g}</h2>
                  <ul className="divide-y divide-slate-100">
                    {list.map((a) => {
                      const cur = choiceFor(cfg, a.key, role.key);
                      const isChanged = cur !== defaultChoice(a.key, role.key);
                      return (
                        <li key={a.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900">{a.label}{isChanged && <span className="ml-1 text-violet-700" title="Changed from normal">•</span>}</p>
                            <p className="text-xs text-slate-500">Normally goes to: {a.who}</p>
                          </div>
                          <div className="flex w-full shrink-0 overflow-hidden rounded-lg border border-slate-300 sm:w-auto">
                            {alertOptions(a.mode).map((o) => (
                              <label key={o.value} className="flex min-h-11 min-w-16 flex-1 cursor-pointer sm:flex-none select-none items-center justify-center border-l border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 first:border-l-0 has-[:checked]:bg-violet-700 has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-violet-400">
                                <input type="radio" name={a.key} value={o.value} defaultChecked={cur === o.value} className="sr-only" />
                                {o.label}
                              </label>
                            ))}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </fieldset>

          {canEdit && (
            <div className="sticky bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-30 flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
              <button className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white">Save {role.name}</button>
              {changed > 0 && <button formAction={resetRoleNotifications} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm text-slate-700">Back to normal</button>}
            </div>
          )}
        </form>
      )}
    </div>
  );
}
