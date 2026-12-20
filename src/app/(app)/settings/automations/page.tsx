import Link from "next/link";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { dealsHeld, dealsMatching } from "@/lib/automations";
import { addRule, addSoldWithRule, runNow, updateRule, updateSoldWithRule } from "./actions";
import { soldWithRules } from "@/lib/order-ahead";
import { galleryStyles } from "@/lib/gallery";
import { can } from "@/lib/permissions";
import { ConfirmationsSection } from "./confirmations";
import { RepAlertsSection } from "./rep-alerts";
import { QuoteAlertsSection } from "./quote-alerts";
import { BookingAlertsSection } from "./booking-alerts";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const wait = (h: number) => (h % 24 === 0 ? `${h / 24} day${h === 24 ? "" : "s"}` : `${h} hour${h === 1 ? "" : "s"}`);

export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireAccess("automations");
  const sp = await searchParams;
  const [rules, stages, last, soldWith, styles, prodStages] = await Promise.all([
    db.automationRule.findMany({ orderBy: { createdAt: "asc" } }),
    db.pipelineStage.findMany({ where: { pipeline: "SALES" }, orderBy: { order: "asc" } }),
    db.setting.findUnique({ where: { key: "automations.lastRunAt" } }),
    soldWithRules(), galleryStyles(),
    db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } }),
  ]);
  const styleName = (k: string) => styles.find((s) => s.key === k)?.label ?? k;
  const prodName = (k: string) => prodStages.find((s) => s.key === k)?.name ?? "(deleted stage)";
  const list = (xs: string[]) => (xs.length < 3 ? xs.join(" or ") : `${xs.slice(0, -1).join(", ")} or ${xs.at(-1)}`);
  const name = (id: string) => stages.find((s) => s.id === id)?.name ?? "(deleted stage)";
  const due = await Promise.all(rules.map((r) => (r.active ? dealsMatching(r, 500).then((d) => d.length) : 0)));
  const held = await Promise.all(rules.map((r) => (r.active ? dealsHeld(r) : Promise.resolve([]))));
  const azDate = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div className="space-y-5 max-w-4xl">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Automations</h1>
        <form action={runNow} className="flex items-center gap-3 text-sm text-slate-500">
          {last && <span>Last ran {new Date(String(last.value)).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</span>}
          <button className="rounded-md border border-slate-300 bg-white px-3 py-1 text-slate-700">Run now</button>
        </form>
      </div>
      <p className="text-sm text-slate-600">Each rule watches one sales stage. When a deal has been there for the set time and no person has logged anything on it (call, text, note, appointment, quote change; the customer opening the quote or notes RyzeOS adds on its own don&apos;t count), it moves the deal and notes why on the customer&apos;s timeline. Rules run every hour.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <ul className="space-y-2">
        {rules.map((r, i) => (
          <li key={r.id} className={`bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-x-4 gap-y-2 items-center ${r.active ? "" : "opacity-60"}`}>
            <div className="grow min-w-60">
              <p className="font-medium text-slate-900">{r.name}{!r.active && <span className="ml-2 text-xs text-amber-700">Paused</span>}</p>
              <p className="text-sm text-slate-600">In <b>{name(r.fromStageId)}</b> with no activity for <b>{wait(r.hours)}</b> → move to <b>{name(r.toStageId)}</b></p>
              <p className="text-xs text-slate-500">{r.runCount} deal{r.runCount === 1 ? "" : "s"} moved so far{r.active ? ` · ${due[i]} waiting to move on the next run` : ""}</p>
              {held[i].length > 0 && (
                <details className="mt-1 text-xs text-slate-600">
                  <summary className="cursor-pointer text-slate-500">{held[i].length}{held[i].length === 20 ? "+" : ""} past {wait(r.hours)} but held by recent activity</summary>
                  <ul className="mt-1 space-y-0.5">
                    {held[i].map((d) => { const a = d.activities[0]; return (
                      <li key={d.id}><Link href={`/customers/${d.customerId}`} className="text-violet-700 underline">{d.customer.displayName}</Link>
                        {a && <> · {azDate(a.occurredAt)} · {a.user?.name ?? "customer"}: {(a.body ?? a.type).slice(0, 80)}</>}</li>); })}
                  </ul>
                </details>
              )}
            </div>
            <form action={updateRule}><input type="hidden" name="ruleId" value={r.id} /><input type="hidden" name="op" value={r.active ? "pause" : "resume"} />
              <button className="rounded-md border border-slate-300 px-2.5 py-1 text-xs">{r.active ? "Pause" : "Turn on"}</button></form>
            <form action={updateRule}><input type="hidden" name="ruleId" value={r.id} /><input type="hidden" name="op" value="delete" />
              <button className="rounded-md border border-red-300 px-2.5 py-1 text-xs text-red-700">Delete</button></form>
          </li>
        ))}
        {!rules.length && <li className="text-center text-slate-500 py-8">No automations yet.</li>}
      </ul>

      <form action={addRule} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <p className="font-semibold text-slate-900">Add an automation</p>
        <div className="flex flex-wrap gap-2 items-center text-sm text-slate-700">
          <span>When a deal is in</span>
          <select name="fromStageId" required defaultValue="" className={input}><option value="" disabled>Stage…</option>
            {stages.filter((s) => !s.isWon && !s.isLost).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <span>with no activity for</span>
          <input name="amount" type="number" min={1} step={1} defaultValue={72} required className={`${input} w-20`} />
          <select name="unit" defaultValue="hours" className={input}><option value="hours">hours</option><option value="days">days</option></select>
          <span>move it to</span>
          <select name="toStageId" required defaultValue="" className={input}><option value="" disabled>Stage…</option>
            {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        </div>
        <input name="name" placeholder="Name (optional)" className={`${input} w-full`} />
        <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Add automation</button>
      </form>

      <RepAlertsSection canEdit={can(session.perms, "automations", "edit")} />

      <BookingAlertsSection canEdit={can(session.perms, "automations", "edit")} />

      <QuoteAlertsSection canEdit={can(session.perms, "automations", "edit")} />

      <ConfirmationsSection canEdit={can(session.perms, "automations", "edit")} />

      <h2 className="pt-4 text-lg font-semibold text-slate-900">When a project is sold with…</h2>
      <p className="text-sm text-slate-600">When a deal is won and its quote has one of these products, the new project starts in the stage you pick instead of Scheduled By Rep. Products are found by the words in <a href="/settings/gallery" className="text-violet-700 hover:underline">Settings › Gallery</a>. Lines that remove or demo something don&apos;t count.</p>
      <ul className="space-y-2">
        {soldWith.map((r) => (
          <li key={r.id} className={`bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-x-4 gap-y-2 items-center ${r.active ? "" : "opacity-60"}`}>
            <div className="grow min-w-60">
              <p className="text-sm text-slate-700">Sold with <b>{list(r.styles.map(styleName))}</b> → start in <b>{prodName(r.stageKey)}</b>
                {!r.active && <span className="ml-2 text-xs text-amber-700">Paused</span>}</p>
            </div>
            <form action={updateSoldWithRule}><input type="hidden" name="ruleId" value={r.id} /><input type="hidden" name="op" value={r.active ? "pause" : "resume"} />
              <button className="rounded-md border border-slate-300 px-2.5 py-1 text-xs">{r.active ? "Pause" : "Turn on"}</button></form>
            <form action={updateSoldWithRule}><input type="hidden" name="ruleId" value={r.id} /><input type="hidden" name="op" value="delete" />
              <button className="rounded-md border border-red-300 px-2.5 py-1 text-xs text-red-700">Delete</button></form>
          </li>
        ))}
        {!soldWith.length && <li className="text-center text-slate-500 py-6">None yet.</li>}
      </ul>
      <form action={addSoldWithRule} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <p className="font-semibold text-slate-900">Add a “sold with” automation</p>
        <div className="space-y-2 text-sm text-slate-700">
          <p>When a project is sold with</p>
          <div className="flex flex-wrap gap-2">{styles.map((st) => (
            <label key={st.key} className="flex items-center gap-1.5 rounded-full border border-slate-300 px-3 py-1.5">
              <input type="checkbox" name="styles" value={st.key} /> {st.label}</label>))}</div>
          <div className="flex flex-wrap items-center gap-2"><span>start it in</span>
            <select name="stageKey" required defaultValue="" className={input}><option value="" disabled>Stage…</option>
              {prodStages.filter((s) => !s.isWon && !s.isLost).map((s) => <option key={s.id} value={s.key}>{s.name}</option>)}</select></div>
        </div>
        <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Add automation</button>
      </form>

    </div>
  );
}
