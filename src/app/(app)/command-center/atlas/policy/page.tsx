import Link from "next/link";
import { requireCommandCenter } from "@/lib/command-center/access";
import { activePolicy, policyHistory } from "@/lib/atlas/policy-store";
import { db } from "@/lib/db";
import { rollbackPolicyAction, savePolicyAction } from "../actions";

export const dynamic = "force-dynamic";

const AZ = "America/Phoenix";
const when = (s: string) => new Date(s).toLocaleString("en-US", { timeZone: AZ, month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FLAG_LABEL = { enforceGates: "Enforce readiness gates (block release)", issueEscalation: "Issue log escalations", customerMessages: "Customer messages", voice: "Voice calls", level3Proposals: "Level 3: prepare actions for approval", level4Actions: "Level 4: routine actions" } as const;
const input = "w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm";

/**
 * ATLAS policy settings (package §10). Owner only. Every save is a new version with a reason; rollback saves an old
 * version as a new one. Feature flags are shown locked off: each needs its own later phase and David's approval.
 */
export default async function AtlasPolicyPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?: string }> }) {
  await requireCommandCenter();
  const sp = await searchParams;
  const [{ version, policy: p }, history, users] = await Promise.all([
    activePolicy(), policyHistory(),
    db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { in: ["owner", "general_manager", "production_manager", "office_staff"] } } }, orderBy: { name: "asc" }, select: { id: true, name: true, role: { select: { name: true } } } }),
  ]);
  const Field = ({ name, label, value, step = "1", suffix }: { name: string; label: string; value: number; step?: string; suffix?: string }) => (
    <label className="block text-sm"><span className="text-slate-600">{label}</span>
      <span className="mt-0.5 flex items-center gap-1"><input name={name} type="number" step={step} defaultValue={value} className={input} required />{suffix && <span className="text-xs text-slate-500">{suffix}</span>}</span></label>
  );
  const Roster = ({ name, label, picked }: { name: string; label: string; picked: string[] }) => (
    <fieldset className="text-sm"><legend className="text-slate-600">{label}</legend>
      <div className="mt-1 grid gap-1 sm:grid-cols-2">{users.map((u) => (
        <label key={u.id} className="flex items-center gap-2"><input type="checkbox" name={name} value={u.id} defaultChecked={picked.includes(u.id)} /> {u.name} <span className="text-xs text-slate-500">{u.role.name}</span></label>))}</div>
    </fieldset>
  );

  return (
    <div className="mx-auto min-w-0 max-w-3xl space-y-4">
      <header className="space-y-1">
        <Link href="/command-center/atlas" className="text-sm text-violet-700">‹ ATLAS</Link>
        <h1 className="text-2xl font-bold text-slate-900">ATLAS policy</h1>
        <p className="text-sm text-slate-600">Active: {version === 0 ? "the approved defaults (ATLAS package v1.0, Dec 20 2026)" : `version ${version}`}. Each save makes a new version; older versions are kept.</p>
      </header>
      {sp.saved && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Saved as version {sp.saved}.</p>}
      {sp.error && <ul className="list-disc rounded-lg bg-red-50 px-3 py-2 pl-7 text-sm text-red-800">{sp.error.split(" | ").map((e) => <li key={e}>{e}</li>)}</ul>}

      <form action={savePolicyAction} className="space-y-4">
        <input type="hidden" name="basedOn" value={version} />
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Margin bands</h2>
          <p className="text-xs text-slate-500">Lower edge of each band. Below high risk = critical. The quote margin warning (Settings) is separate and unchanged.</p>
          <div className="grid gap-2 sm:grid-cols-4">
            <Field name="m.excellent" label="Excellent from" value={p.margin.excellent} step="0.1" suffix="%" />
            <Field name="m.healthy" label="Healthy from" value={p.margin.healthy} step="0.1" suffix="%" />
            <Field name="m.atRisk" label="At risk (PM review) from" value={p.margin.atRisk} step="0.1" suffix="%" />
            <Field name="m.highRisk" label="High risk (CEO) from" value={p.margin.highRisk} step="0.1" suffix="%" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field name="m.erosion" label="Margin erosion target, under" value={p.margin.erosionTargetPts} step="0.1" suffix="points" />
            <Field name="m.reconcile" label="Job costing reconciled within" value={p.margin.reconcileBusinessDays} suffix="business days" />
          </div>
        </section>

        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Readiness</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field name="r.conditional" label="Conditional from" value={p.readiness.conditional} step="0.1" suffix="%" />
            <Field name="r.atRisk" label="At risk from" value={p.readiness.atRisk} step="0.1" suffix="%" />
            <label className="block text-sm"><span className="text-slate-600">Audit hours before install</span><input name="r.audit" defaultValue={p.readiness.auditHoursBefore.join(", ")} className={`${input} mt-0.5`} /></label>
          </div>
          <p className="text-xs text-slate-500">100% = Ready. A critical item not met is always Not ready.</p>
        </section>

        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Deadlines (business time)</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <Field name="s.salesDocs" label="Sales documentation" value={p.sla.salesDocsHours} step="0.5" suffix="h" />
            <Field name="s.handoff" label="Production review" value={p.sla.handoffReviewHours} step="0.5" suffix="h" />
            <Field name="s.minor" label="Minor corrections" value={p.sla.minorCorrectionHours} step="0.5" suffix="h" />
            <Field name="s.major" label="Major corrections" value={p.sla.majorCorrectionDays} step="0.5" suffix="days" />
            <Field name="s.welcome" label="Customer welcome" value={p.sla.welcomeDays} step="0.5" suffix="days" />
            <Field name="s.acceptance" label="Standard acceptance" value={p.sla.acceptanceDays} step="0.5" suffix="days" />
          </div>
          <h3 className="pt-1 text-sm font-medium text-slate-800">Issue acknowledgment</h3>
          <div className="grid gap-2 sm:grid-cols-5">
            <label className="block text-sm"><span className="text-slate-600">P1 critical</span><input disabled value="Immediate" className={`${input} mt-0.5 bg-slate-50`} /></label>
            <Field name="ack.P2" label="P2 high" value={p.ack.P2} step="0.5" suffix="h" />
            <Field name="ack.P3" label="P3 moderate" value={p.ack.P3} step="0.5" suffix="h" />
            <Field name="ack.P4" label="P4 low" value={p.ack.P4} step="0.5" suffix="h" />
            <Field name="ack.P5" label="P5 improvement" value={p.ack.P5} step="0.5" suffix="h" />
          </div>
        </section>

        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Work calendar (Arizona time)</h2>
          <div className="flex flex-wrap gap-3 text-sm">{DAYS.map((d, i) => <label key={d} className="flex items-center gap-1"><input type="checkbox" name="c.days" value={i} defaultChecked={p.calendar.workdays.includes(i)} /> {d}</label>)}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-sm"><span className="text-slate-600">Start</span><input name="c.start" type="time" defaultValue={p.calendar.start} className={`${input} mt-0.5`} /></label>
            <label className="block text-sm"><span className="text-slate-600">End</span><input name="c.end" type="time" defaultValue={p.calendar.end} className={`${input} mt-0.5`} /></label>
          </div>
          <label className="block text-sm"><span className="text-slate-600">Holidays (one date per line, like 2026-12-25)</span>
            <textarea name="c.holidays" rows={3} defaultValue={p.calendar.holidays.join("\n")} className={`${input} mt-0.5`} /></label>
          <p className="text-xs text-slate-500">Work days and hours are placeholders (Mon–Fri 7–5) until you confirm them.</p>
        </section>

        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Escalation roster</h2>
          <p className="text-xs text-slate-500">Needed before issue escalation can ever be switched on. Saving this sends nothing.</p>
          <Roster name="ro.pm" label="Production Manager(s)" picked={p.roster.productionManagerIds} />
          <Roster name="ro.backup" label="Backup when the PM doesn't answer" picked={p.roster.backupIds} />
          <Roster name="ro.ceo" label="CEO escalation (P1, financial risk, unresolved)" picked={p.roster.ceoIds} />
        </section>

        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Switches</h2>
          <ul className="space-y-1 text-sm">{Object.entries(FLAG_LABEL).map(([k, label]) => (
            <li key={k} className="flex items-center justify-between gap-2"><span>{label}</span><span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Off · locked in this preview</span></li>))}</ul>
        </section>

        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <label className="block text-sm"><span className="text-slate-600">Why are you changing it?</span><input name="reason" required maxLength={300} className={`${input} mt-0.5`} placeholder="e.g. Confirmed work hours with the PM" /></label>
          <button className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white">Save as version {(history[0]?.version ?? 0) + 1}</button>
        </section>
      </form>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">History</h2>
        {!history.length && <p className="text-sm text-slate-500">No changes yet: the approved defaults are in use.</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {history.map((h) => (
            <li key={h.version} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span><b>Version {h.version}</b>{h.version === version && <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">Active</span>}<span className="block text-xs text-slate-500">{when(h.at)} · {h.byName ?? "Unknown"} · {h.reason}</span></span>
              {h.version !== version && <form action={rollbackPolicyAction}><input type="hidden" name="version" value={h.version} /><button className="text-xs font-medium text-violet-700">Make active again</button></form>}
            </li>))}
          {version !== 0 && <li className="flex items-center justify-between py-2"><span className="text-slate-600">Approved defaults</span><form action={rollbackPolicyAction}><input type="hidden" name="version" value={0} /><button className="text-xs font-medium text-violet-700">Go back to defaults</button></form></li>}
        </ul>
      </section>
    </div>
  );
}
