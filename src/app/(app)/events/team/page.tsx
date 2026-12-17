import Link from "next/link";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { usd } from "@/lib/format";
import { EventsTabs } from "@/components/events/events-tabs";
import { PeriodPicker } from "@/components/events/worker-period";
import { addNewAmbassadors, hoursLabel, payPeriod, payReport, eventConfig, periodLabel, HOME_OMIT } from "@/lib/events";
import { addTeamMemberAction } from "../actions";

const input = "mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm";

/** The brand ambassadors: who's on the team, their hours, mileage, bonuses and pay for a pay period. */
export default async function EventsTeamPage({ searchParams }: { searchParams: Promise<{ p?: string; ok?: string; error?: string }> }) {
  const { perms, user } = await requireAccess("events", "edit");
  const sp = await searchParams;
  const pay = can(perms, "events", "approve");
  const cfg = await eventConfig();
  const period = payPeriod(cfg.payPeriod, Math.min(0, Math.round(Number(sp.p) || 0)), new Date(), cfg.payPeriodStart);
  await addNewAmbassadors().catch(() => {});
  const [{ rows }, others, me] = await Promise.all([
    payReport(period),
    db.user.findMany({ where: { active: true, deletedAt: null, eventStaff: { is: null } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } }),
    db.eventStaff.findUnique({ where: { userId: user.id }, omit: HOME_OMIT }),
  ]);
  let fresh: { name: string; email: string; password: string; sent?: boolean; reason?: string | null } | null = null;
  try { const raw = (await cookies()).get("ryze_event_newpw")?.value; fresh = raw ? JSON.parse(raw) : null; } catch { /* ignore */ }
  const active = rows.filter((r) => r.active), inactive = rows.filter((r) => !r.active);
  const sum = (k: "hours" | "hourlyPay" | "mileagePay" | "bonus" | "total") => active.reduce((a, r) => a + r[k], 0);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Brand ambassadors</h1>
      <EventsTabs perms={perms} on="team" onTeam={!!me?.active} />
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {fresh && (
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-950">
          <p className="font-semibold">Login for {fresh.name}</p>
          <p className="mt-1">Email: <b>{fresh.email}</b><br />Temporary password: <b className="font-mono text-base">{fresh.password}</b></p>
          <p className="mt-1 text-xs">{fresh.sent ? `✓ We emailed this to ${fresh.email}. If it doesn't arrive, send it to them yourself.`
            : `${fresh.reason ? `The email didn't go out (${fresh.reason}). ` : ""}Send these to them.`} They sign in at ryzeos.net and pick their own password. This shows only for a few minutes.</p>
        </div>
      )}

      <PeriodPicker base="/events/team" period={period} />
      {pay && active.length > 0 && (
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          {[["Hours", hoursLabel(sum("hours"))], ["Wages", usd(sum("hourlyPay"))], ["Mileage + bonuses", usd(sum("mileagePay") + sum("bonus"))], ["Total pay", usd(sum("total"))]].map(([l, v]) => (
            <div key={l} className="rounded-xl border border-slate-200 bg-white px-2 py-3"><p className="text-lg font-bold tabular-nums text-slate-900">{v}</p><p className="text-xs text-slate-500">{l}</p></div>))}
        </div>
      )}

      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {active.map((r) => (
          <li key={r.userId}><Link href={`/events/team/${r.userId}${period.offset ? `?p=${period.offset}` : ""}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 active:bg-slate-100">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${r.onClock ? "animate-pulse bg-green-600" : "bg-slate-300"}`} title={r.onClock ? "On the clock" : undefined} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-900">{r.name}</span>
              <span className="block truncate text-sm text-slate-500">{[hoursLabel(r.hours), `${r.paidMiles} mi`, `${r.leads} leads`, `${r.ran} ran`, `${r.sold} sold`, pay ? `${usd(r.hourlyRate, 2)}/hr` : null].filter(Boolean).join("  |  ")}</span>
              {(r.flags > 0 || r.missingMiles > 0) && <span className="block text-xs font-medium text-amber-700">{[r.flags ? `⚠︎ ${r.flags} to check` : null, r.missingMiles ? `${r.missingMiles} day${r.missingMiles === 1 ? "" : "s"} missing miles` : null].filter(Boolean).join(" · ")}</span>}
            </span>
            {pay && <span className="shrink-0 text-right"><span className="block font-semibold tabular-nums text-slate-900">{usd(r.total, 2)}</span><span className="block text-xs text-slate-500">pay</span></span>}
          </Link></li>))}
        {!active.length && <li className="px-4 py-6 text-center text-sm text-slate-500">No brand ambassadors yet. Add your first one below.</li>}
      </ul>
      {pay && <p className="text-xs text-slate-500">Pay for {periodLabel(period)}: hours × each person&apos;s hourly rate, plus mileage (round trip − {cfg.deductMiles} mi a day, × ${cfg.mileageRate}/mi), plus {usd(cfg.ranBonus)} per ran appointment or {usd(cfg.soldBonus)} per sold one (split 50/50 when two brand ambassadors set the lead together). Change the amounts in <Link href="/settings/events" className="text-violet-700 hover:underline">Settings › Events</Link>.</p>}

      <details className="rounded-xl border border-slate-200 bg-white p-4" open={!active.length}>
        <summary className="cursor-pointer font-semibold text-slate-900">+ Add a brand ambassador</summary>
        <form action={addTeamMemberAction} className="mt-3 space-y-3">
          <p className="text-sm text-slate-600">New to RyzeOS? Fill in their name and email and they get a login with the Brand Ambassador role.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm text-slate-700">Name<input name="name" className={input} /></label>
            <label className="text-sm text-slate-700">Email (their login)<input name="email" type="email" className={input} /></label>
            <label className="text-sm text-slate-700">Phone<input name="phone" inputMode="tel" className={input} /></label>
          </div>
          {others.length > 0 && (
            <label className="block text-sm text-slate-700">Or someone who already has a login
              <select name="userId" defaultValue="" className={input}><option value="">—</option>{others.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.role.name})</option>)}</select></label>
          )}
          {pay && <label className="block text-sm text-slate-700">Hourly rate ($)<input name="hourlyRate" inputMode="decimal" placeholder="e.g. 18" className={`${input} sm:max-w-40`} /></label>}
          <button className="rounded-lg bg-violet-700 px-4 py-2.5 text-sm font-medium text-white">Add to the team</button>
        </form>
      </details>

      {inactive.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer text-slate-500">Past brand ambassadors ({inactive.length})</summary>
          <ul className="mt-2 space-y-1">{inactive.map((r) => <li key={r.userId}><Link href={`/events/team/${r.userId}`} className="text-violet-700 hover:underline">{r.name}</Link></li>)}</ul></details>
      )}
    </div>
  );
}
