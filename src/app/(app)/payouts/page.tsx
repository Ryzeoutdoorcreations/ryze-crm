import { Fragment } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { date, usd } from "@/lib/format";
import { getSetting } from "@/lib/settings";
import { repRows, subRows } from "@/lib/payouts";
import { parsePlans } from "@/lib/goodleap-plans";
import { PAYOUT_REP_COOKIE, onlyRep, payoutChoice, payoutReps, repSections } from "@/lib/payout-sort";
import { PayoutRepSort } from "@/components/payout-rep-sort";
import { RepFinalizeForm, SubFinalizeForm } from "@/components/payout-forms";
import { addendumDates, lockedMonths, monthCounts, tierConfig } from "@/lib/commission-months";
import { monthLabel, monthOf, monthRange } from "@/lib/commission-tiers";
import { TrueUps, trueUpText } from "./true-ups";
import { azDay, azNoon, nextPayday, paydayFor, paySchedule, scheduleText, PAID_METHODS, WEEKDAYS } from "@/lib/payday";
import { saveAddendumDatesAction, markPaidAction, reopenPayoutAction, saveCommissionRulesAction, sendBackSubInvoiceAction, setPayDateAction, undoPaidAction } from "./actions";
import type { InvoiceExtra, InvoiceLine } from "@/lib/sub-invoices";

const SHOW = { ready: "Ready to pay", waiting: "Waiting", finalized: "Finalized", paid: "Paid" } as const;
const dayLabel = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "America/Phoenix" });
type Show = keyof typeof SHOW;

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ tab?: string; show?: string; ok?: string; error?: string }> }) {
  const session = await requireAccess("commissions");
  const sp = await searchParams;
  const tab = sp.tab === "sub" ? "sub" : sp.tab === "trueup" ? "trueup" : "rep";
  // "invoices" (Sub pay only): subs' invoices sent from the app and waiting for the PM (David 2026-12-15).
  const show: Show | "invoices" = sp.show === "waiting" || sp.show === "paid" || sp.show === "finalized" ? sp.show : sp.show === "invoices" && tab === "sub" ? "invoices" : "ready";
  const canEdit = can(session.perms, "commissions", "edit");
  const [allReps, allSubs, sheets, ratePct, capPct, feeText, cfg, signed] = await Promise.all([repRows(), subRows(), db.rateSheet.count({ where: { rates: { some: {} } } }),
    getSetting("commissions.ratePercent"), getSetting("commissions.maxConcessionPercent"), getSetting("goodleap.dealerFees"), tierConfig(), addendumDates()]);
  // Sort by sales rep, or one rep only (David 2026-12-30). Counts and the To pay box follow the picked rep.
  const repList = payoutReps([...allReps, ...allSubs]);
  const choice = payoutChoice((await cookies()).get(PAYOUT_REP_COOKIE)?.value, repList);
  const reps = onlyRep(allReps, choice), subs = onlyRep(allSubs, choice);
  const onlyName = repList.find((r) => r.id === choice)?.name;
  const schedule = await paySchedule();
  const payday = nextPayday(schedule), cutoffDays = await getSetting("commissions.cutoffDays"), cutoff = new Date(payday.getTime() - cutoffDays * 86_400_000);
  const today = azDay(new Date());
  // Finalized commissions not paid yet, by payday: what the office needs to pay out and when.
  const due = [...reps.filter((r) => r.status === "finalized").map((r) => ({ payout: r.payout!, show: "rep" })), ...reps.filter((r) => r.trueUp?.state === "finalized").map((r) => ({ payout: r.trueUp!.payout!, show: "trueup" }))];
  const dueByDay = [...due.reduce((m, r) => { const d = r.payout.payDate ? azDay(r.payout.payDate) : "none"; m.set(d, [...(m.get(d) ?? []), r]); return m; }, new Map<string, typeof due>())]
    .sort(([a], [b]) => a.localeCompare(b));
  const plans = parsePlans(feeText);
  const subInvoices = new Map((await db.subInvoice.findMany({ where: { jobId: { in: [...new Set(subs.map((r) => r.job.id))] } } })).map((i) => [`${i.jobId}:${i.crewMemberId}`, i]));
  const invOf = (r: (typeof subs)[number]) => subInvoices.get(`${r.job.id}:${r.crew.id}`) ?? null;
  const invoicesIn = subs.filter((r) => !r.payout && invOf(r)?.status === "submitted");
  const listed = (r: (typeof rows)[number]) => show === "invoices" ? !r.payout && invOf(r as (typeof subs)[number])?.status === "submitted" : r.status === show;
  const rows = tab === "sub" ? subs : reps;
  const counts = Object.fromEntries((Object.keys(SHOW) as Show[]).map((k) => [k, rows.filter((r) => r.status === k).length])) as Record<Show, number>;
  const href = (t: string, s: string) => `/payouts?tab=${t}&show=${s}`;
  const finalizedBy = new Map((await db.user.findMany({ where: { id: { in: [...rows.map((r) => r.payout), ...reps.map((r) => r.trueUp?.payout)].flatMap((p) => [p?.finalizedById, p?.paidById]).filter(Boolean) as string[] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const who = (id: string | null) => id ? ` by ${finalizedBy.get(id) ?? "someone"}` : "";
  // True-ups: every month since the tiers started, each rep on the addendum with their ratio and the jobs they sold in it.
  const thisMonth = monthOf(new Date());
  const team = await db.user.findMany({ where: { OR: [{ id: { in: [...signed.keys()] } }, { active: true, deletedAt: null, role: { key: "sales_rep" } }] }, select: { id: true, name: true, active: true, deletedAt: true }, orderBy: { name: "asc" } });
  const locks = tab === "trueup" ? await lockedMonths() : new Map<string, never>();
  const months = tab !== "trueup" ? [] : await Promise.all(monthRange(cfg.from, thisMonth).reverse().slice(0, 12).map(async (month) => {
    const sold = reps.filter((r) => r.trueUp && r.soldMonth === month);
    const people = team.filter((u) => (!choice || choice === "by-rep" || choice === u.id) && (sold.some((r) => r.trueUp!.payeeId === u.id) || ((signed.get(u.id)?.on.slice(0, 7) ?? "9999") <= month && ((u.active && !u.deletedAt) || locks.has(`${u.id}|${month}`)))));
    const counts = await monthCounts(people.map((u) => u.id), month);
    return { month, reps: people.map((u) => ({ month, rep: { id: u.id, name: u.name }, lock: locks.get(`${u.id}|${month}`) ?? null, count: counts.get(u.id)!, rows: sold.filter((r) => r.trueUp!.payeeId === u.id) })) };
  }));
  const owedCount = reps.filter((r) => r.trueUp?.state === "owed").length;
  const tierText = `${cfg.base}% to start; ${cfg.tiers.map((t) => `${t.from}% closing ratio = ${t.rate}%`).join(", ")}`;
  const field = "rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
  const Paid = ({ p }: { p: NonNullable<(typeof rows)[number]["payout"]> }) => (
    <div className="space-y-2 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
      <div className="flex flex-wrap items-center gap-3">
        <span>Finalized {usd(p.amount, 2)} on {date(p.createdAt)}{who(p.finalizedById)}{p.note ? ` · ${p.note}` : ""}</span>
        {canEdit && !p.paidAt && <form action={reopenPayoutAction} className="ml-auto"><input type="hidden" name="id" value={p.id} />
          <button className="rounded border border-green-300 bg-white px-2.5 py-1 text-xs text-green-900">Reopen</button></form>}
      </div>
      {p.paidAt ? (
        <div className="flex flex-wrap items-center gap-3 font-medium">
          <span>✅ Paid {dayLabel(p.paidAt)} · {p.paidMethod}{p.paidRef ? ` #${p.paidRef.replace(/^#/, "")}` : ""}{who(p.paidById)}</span>
          {canEdit && <form action={undoPaidAction} className="ml-auto"><input type="hidden" name="id" value={p.id} />
            <button className="rounded border border-green-300 bg-white px-2.5 py-1 text-xs font-normal text-green-900">Undo paid</button></form>}
        </div>
      ) : (<>
        {p.payDate && <p className={azDay(p.payDate) < today ? "font-medium text-red-700" : "font-medium"}>Payday: {dayLabel(p.payDate)}{azDay(p.payDate) < today ? " (past due)" : ""}</p>}
        {canEdit && (
          <div className="flex flex-wrap items-end gap-2 border-t border-green-200 pt-2">
            <form action={markPaidAction} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={p.id} />
              <label className="text-xs">Paid on<input type="date" name="paidOn" defaultValue={today} className={`block ${field}`} /></label>
              <label className="text-xs">How<select name="method" defaultValue="Direct deposit" className={`block ${field}`}>{PAID_METHODS.map((m) => <option key={m}>{m}</option>)}</select></label>
              <label className="text-xs">Check / ref # <span className="text-green-700">(optional)</span><input name="ref" className={`block w-32 ${field}`} /></label>
              <button className="rounded-md bg-green-700 px-4 py-2.5 font-medium text-white">Mark paid</button>
            </form>
            {p.kind !== "sub" && <form action={setPayDateAction} className="flex items-end gap-2 sm:ml-auto">
              <input type="hidden" name="id" value={p.id} />
              <label className="text-xs">Move payday<input type="date" name="payDate" defaultValue={p.payDate ? azDay(p.payDate) : azDay(payday)} className={`block ${field}`} /></label>
              <button className="rounded border border-green-300 bg-white px-3 py-2.5 text-xs text-green-900">Save</button>
            </form>}
          </div>)}
      </>)}
    </div>
  );
  const Deds = ({ list }: { list: { id: string; reason: string; item: string | null; amount: number }[] }) => list.length ? (
    <ul className="space-y-1 text-sm">{list.map((d) => (
      <li key={d.id} className="flex justify-between gap-3 rounded bg-rose-50 px-2 py-1"><span>{d.item ? `${d.item}: ` : ""}{d.reason}</span><span className="tabular-nums text-rose-800">−{usd(d.amount, 2)}</span></li>))}</ul>
  ) : <p className="text-xs text-slate-500">No deductions logged on this job.</p>;

  return (
    <div className="space-y-4 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-900">Commissions &amp; sub pay</h1>
      <p className="text-sm text-slate-600">Check each job, then tap Finalize. Deductions come from the <b>Deductions</b> card on each job page. Reps who signed the commission addendum get {cfg.base}% once a job is complete and paid in full, plus a true-up when the month it was sold in earned more ({cfg.tiers.map((t) => `${t.from}% closing ratio = ${t.rate}%`).join(", ")}), for jobs sold from {monthLabel(cfg.from)}. Everything else pays {ratePct}%. Discount plus GoodLeap fee can&apos;t pass {capPct}%. Finalized commissions are paid on the next payday ({scheduleText(schedule)}; next is <b>{dayLabel(payday)}</b>{cutoffDays > 0 && <>, for jobs complete and paid in full by <b>{dayLabel(cutoff)}</b></>}). Tap <b>Mark paid</b> once the money goes out.</p>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <div className="grid grid-cols-3 gap-2">
        {(["rep", "trueup", "sub"] as const).map((t) => (
          <Link key={t} href={href(t, show === "invoices" ? "ready" : show)} className={`rounded-xl border px-2 py-3 text-center font-medium sm:px-4 ${tab === t ? "border-violet-600 bg-violet-50 text-violet-900" : "border-slate-200 bg-white text-slate-700"}`}>
            {t === "rep" ? "Rep commissions" : t === "trueup" ? "True-ups" : "Sub pay"}
            <span className="block text-xs font-normal text-slate-500">{t === "trueup" ? `${owedCount} to finalize` : `${(t === "rep" ? reps : subs).filter((r) => r.status === "ready").length} ready`}</span>
          </Link>))}
      </div>
      {tab !== "trueup" && <div className="flex gap-1 overflow-x-auto">
        {(Object.keys(SHOW) as Show[]).map((s) => (
          <Link key={s} href={href(tab, s)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${show === s ? "bg-slate-900 text-white" : "bg-white border border-slate-200 text-slate-700"}`}>{SHOW[s]} {counts[s]}</Link>))}
        {tab === "sub" && <Link href={href("sub", "invoices")} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm ${show === "invoices" ? "bg-violet-700 text-white" : invoicesIn.length ? "border border-violet-300 bg-violet-50 font-medium text-violet-800" : "bg-white border border-slate-200 text-slate-700"}`}>🧾 Invoices to review {invoicesIn.length}</Link>}
      </div>}

      <PayoutRepSort reps={repList} value={choice} />

      {tab !== "sub" && dueByDay.length > 0 && (
        <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950">
          <p className="font-medium">To pay</p>
          <ul className="mt-1 space-y-0.5">{dueByDay.map(([d, list]) => (
            <li key={d} className={`flex justify-between gap-3 ${d !== "none" && d < today ? "text-red-700" : ""}`}>
              <Link href={list.some((x) => x.show === "rep") ? href("rep", "finalized") : href("trueup", "ready")} className="hover:underline">{d === "none" ? "No payday set" : `${dayLabel(azNoon(d))}${d < today ? " (past due)" : ""}`} · {[["commission", list.filter((x) => x.show === "rep").length], ["true-up", list.filter((x) => x.show === "trueup").length]].filter(([, k]) => k).map(([w, k]) => `${k} ${w}${k === 1 ? "" : "s"}`).join(" + ")}</Link>
              <span className="tabular-nums font-medium">{usd(list.reduce((s, r) => s + Number(r.payout.amount), 0), 2)}</span></li>))}</ul>
        </div>
      )}

      {tab === "sub" && !sheets && (
        <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-2 text-sm text-amber-900">The install rate sheets are empty, so expected sub pay shows $0. Fill them in on <Link href="/settings/crews/rates" className="underline">Settings → Crews → Install rates</Link>, and put each sub on a sheet.</p>
      )}

      {tab === "trueup" && <TrueUps months={months} cfg={cfg} payday={payday} canEdit={canEdit} canRecheck={can(session.perms, "commissions", "approve")} paidBox={(p) => <Paid p={p} />} />}

      {tab !== "trueup" && <div className="space-y-3">
        {tab === "rep" && repSections(reps.filter(listed), choice).map((sec) => <Fragment key={sec.id}>
          {sec.name && <SectionHead name={sec.name} count={sec.rows.length} total={sec.rows.reduce((s, r) => s + (r.payout ? Number(r.payout.amount) : r.commission - r.dedTotal), 0)} />}
          {sec.rows.map((r) => (
          <details key={r.job.id} className="rounded-xl border border-slate-200 bg-white" open={show === "ready" && counts.ready <= 3}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="font-medium text-slate-900">{r.rep.name}</span>
              <span className="text-sm text-slate-500">Job #{r.job.number} · {r.job.customer}</span>
              {r.job.completedAt && <span className="text-sm font-medium text-slate-700">Completed {date(r.job.completedAt)}</span>}
              <span className="text-sm text-slate-600">Payment fully collected: <b className={r.collected ? "text-green-700" : "text-red-700"}>{r.collected ? "Yes" : "No"}</b></span>
              {r.left && <span className="rounded bg-rose-100 px-2 py-0.5 text-xs text-rose-800">{r.forfeited ? "Rep left, no commission" : "No longer with Ryze"}</span>}
              {r.trueUp && r.soldMonth && !r.forfeited && <span className="rounded bg-violet-100 px-2 py-0.5 text-xs text-violet-800">Sold {monthLabel(r.soldMonth, false)} · {r.ratePct}%</span>}
              {r.overPct !== null && r.overPct > 0 && <span className="rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">Over {r.maxPct}%</span>}
              {r.overPct === null && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Check GoodLeap fee</span>}
              {r.dedTotal > 0 && <span className="rounded bg-rose-100 px-2 py-0.5 text-xs text-rose-800">−{usd(r.dedTotal, 2)}</span>}
              <span className="ml-auto font-semibold tabular-nums">{usd(r.payout ? Number(r.payout.amount) : Math.max(0, r.commission - r.dedTotal), 2)}</span>
            </summary>
            <div className="space-y-3 border-t border-slate-100 px-4 py-3">
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div><p className="text-xs text-slate-500">Contract total</p><p className="tabular-nums">{usd(r.total, 2)}</p>
                  {r.coCount > 0 && <p className="text-xs text-slate-500">incl. {r.coCount} change order{r.coCount === 1 ? "" : "s"} {usd(r.coTotal, 2)}</p>}</div>
                <div><p className="text-xs text-slate-500">Commission {r.ratePct}%</p><p className="tabular-nums">{usd(r.commission, 2)}</p></div>
                <div><p className="text-xs text-slate-500">Discount</p><p className="tabular-nums">{usd(r.discount, 2)} ({r.discountPct}%)</p>{r.raise > 0 && <p className="text-xs text-sky-800">Rep raised prices +{usd(r.raise, 2)}; discount counts from {usd(r.original, 2)}</p>}</div>
                <div><p className="text-xs text-slate-500">Paid with</p><p>{r.paymentMethod === "financing" ? `${r.lender}${r.plan && r.lender === "GoodLeap" ? ` · ${r.plan}` : ""}${r.feePct !== null ? ` · fee ${r.feePct}%` : ""}` : "Card / check"}</p></div>
              </div>
              {r.trueUp && <p className="rounded-md bg-violet-50 px-3 py-2 text-sm text-violet-950">{trueUpText(r, cfg)}. <Link href={href("trueup", "ready")} className="underline">See True-ups</Link></p>}
              <Deds list={r.deductions} />
              {r.waiting && !r.payout && <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">Waiting: {r.waiting}.</p>}
              {r.payout ? <Paid p={r.payout} /> : r.status === "ready" && canEdit && (
                <RepFinalizeForm payDate={azDay(paydayFor(schedule, cutoffDays, r.earnedAt))} jobId={r.job.id} commission={r.commission} dedTotal={r.dedTotal} discountPct={r.discountPct} maxPct={r.maxPct}
                  subtotal={r.original} financed={r.paymentMethod === "financing"} feePct={r.feePct} plans={plans} defaultPlan={r.plan} />)}
              <Link href={`/jobs/${r.job.id}#deductions`} className="inline-block text-sm text-violet-700 hover:underline">Open job #{r.job.number}</Link>
            </div>
          </details>
        ))}</Fragment>)}

        {tab === "sub" && repSections(subs.filter(listed), choice).map((sec) => <Fragment key={sec.id}>
          {sec.name && <SectionHead name={sec.name} count={sec.rows.length} total={sec.rows.reduce((s, r) => s + (r.payout ? Number(r.payout.amount) : r.expected - r.dedTotal), 0)} />}
          {sec.rows.map((r) => { const inv = invOf(r); return (
          <details key={`${r.job.id}-${r.crew.id}`} className="rounded-xl border border-slate-200 bg-white" open={(show === "ready" && counts.ready <= 3) || (show === "invoices" && invoicesIn.length <= 3)}>
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="font-medium text-slate-900">{r.crew.name}</span>
              {inv && !r.payout && <span className={`rounded px-2 py-0.5 text-xs ${inv.status === "returned" ? "bg-red-100 text-red-800" : "bg-violet-100 text-violet-800"}`}>{inv.status === "returned" ? "🧾 Sent back" : `🧾 Invoice ${usd(inv.total, 2)}`}</span>}
              <span className="text-sm text-slate-500">Job #{r.job.number} · {r.job.customer}</span>
              {r.job.completedAt && <span className="text-sm font-medium text-slate-700">Completed {date(r.job.completedAt)}</span>}
              {!r.crew.sheet && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">No rate sheet</span>}
              {r.dedTotal > 0 && <span className="rounded bg-rose-100 px-2 py-0.5 text-xs text-rose-800">−{usd(r.dedTotal, 2)}</span>}
              <span className="ml-auto font-semibold tabular-nums">{usd(r.payout ? Number(r.payout.amount) : r.expected - r.dedTotal, 2)}</span>
            </summary>
            <div className="space-y-3 border-t border-slate-100 px-4 py-3">
              <p className="text-xs text-slate-500">{r.crew.sheet ?? "Not on a rate sheet yet"}{r.job.completedAt ? "" : " · job still in progress"}</p>
              {r.lines.length ? (
                <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="font-normal">Line</th><th className="text-right font-normal">Qty</th><th className="text-right font-normal">Rate</th><th className="text-right font-normal">Expected</th></tr></thead>
                  <tbody>{r.lines.map((l) => (
                    <tr key={l.name} className="border-t border-slate-100"><td className="py-1 pr-2">{l.name}{l.service && <span className="block text-xs text-slate-500">{l.service}{l.outOfTown ? " · out of town" : ""}</span>}</td><td className="py-1 text-right tabular-nums">{l.quantity} {l.unit}</td>
                      <td className="py-1 text-right tabular-nums">{usd(l.rate ?? 0, 2)}</td><td className="py-1 text-right tabular-nums">{usd(l.expected, 2)}</td></tr>))}
                    <tr className="border-t border-slate-200 font-medium"><td colSpan={3} className="py-1">Rate sheet total</td><td className="py-1 text-right tabular-nums">{usd(r.expected, 2)}</td></tr></tbody></table>
              ) : <p className="text-sm text-slate-500">No line on this contract has a rate on {r.crew.sheet ?? "a rate sheet"} yet.</p>}
              {r.unpaid.length > 0 && <p className="text-xs text-slate-500">Paying $0 on (someone else&apos;s work, or <Link href="/settings/crews/rates/links?show=unlinked" className="text-violet-700 underline">link it to a rate</Link>): {r.unpaid.map((u) => `${u.name} (${u.why})`).join(", ")}</p>}
              {inv && <SubInvoiceCard inv={inv} canSendBack={canEdit && !r.payout && inv.status === "submitted"} />}
              <Deds list={r.deductions} />
              {r.payout ? <Paid p={r.payout} /> : canEdit && <SubFinalizeForm key={inv?.updatedAt.toISOString() ?? "none"} jobId={r.job.id} crewId={r.crew.id} expected={r.expected} dedTotal={r.dedTotal}
                invoiceTotal={inv && inv.status === "submitted" ? Number(inv.total) : null} />}
              <Link href={`/jobs/${r.job.id}#deductions`} className="inline-block text-sm text-violet-700 hover:underline">Open job #{r.job.number}</Link>
            </div>
          </details>
        ); })}</Fragment>)}
        {!rows.filter(listed).length && <p className="rounded-xl border border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-500">{show === "invoices" ? `No sub invoices waiting${onlyName ? ` for ${onlyName}` : ""}.` : `Nothing ${SHOW[show].toLowerCase()} ${onlyName ? `for ${onlyName}` : "here"}.`}</p>}
      </div>}

      {can(session.perms, "commissions", "approve") && (
        <details className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">Commission rules</summary>
          <form action={saveCommissionRulesAction} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-600">Flat commission % (sales not on the addendum)<input name="ratePercent" inputMode="decimal" defaultValue={ratePct} className="block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="text-xs text-slate-600">Max discount + GoodLeap fee %<input name="maxConcessionPercent" inputMode="decimal" defaultValue={capPct} className="block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="text-xs text-slate-600">Commission payday<select name="payWeekday" defaultValue={schedule.weekday} className="block rounded-md border border-slate-300 px-3 py-2">
              {WEEKDAYS.map((w, i) => <option key={w} value={i}>{w}</option>)}</select></label>
            <label className="text-xs text-slate-600">How often<select name="payFrequency" defaultValue={schedule.frequency} className="block rounded-md border border-slate-300 px-3 py-2">
              <option value="weekly">Every week</option><option value="biweekly">Every other week</option></select></label>
            <label className="text-xs text-slate-600">A recent payday (every other week only)<input type="date" name="payAnchor" defaultValue={schedule.anchor} className="block rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="text-xs text-slate-600">Payroll cutoff, days before payday<input name="cutoffDays" inputMode="numeric" defaultValue={cutoffDays} className="block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="block w-full text-xs text-slate-600">GoodLeap dealer fees, one plan per line: <i>Plan | fee %</i> (update when GoodLeap sends a new rate sheet)
              <textarea name="dealerFees" rows={6} defaultValue={feeText} className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs" /></label>
            <label className="text-xs text-slate-600">Addendum starting commission %<input name="baseRatePercent" inputMode="decimal" defaultValue={cfg.base} className="block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
            <label className="text-xs text-slate-600">Tiers: <i>closing ratio % | commission %</i>, one per line<textarea name="tiers" rows={3} defaultValue={cfg.tiers.map((t) => `${t.from} | ${t.rate}`).join("\n")} className="block w-56 rounded-md border border-slate-300 px-3 py-2 font-mono" /></label>
            <label className="text-xs text-slate-600">First month on the tiers<input type="month" name="tiersFrom" defaultValue={cfg.from} className="block rounded-md border border-slate-300 px-3 py-2" /></label>
            <button className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white">Save</button>
          </form>
          <form action={saveAddendumDatesAction} className="mt-5 space-y-2 border-t border-slate-100 pt-4">
            <p className="font-medium text-slate-700">Commission addendum signed on</p>
            <p className="text-xs text-slate-500">Only appointments set on or after this day use the tiers ({tierText}). Reps who e-signed it in RyzeOS fill in on their own; type a date for anyone who signed on paper. No date = flat {ratePct}%.</p>
            <ul className="space-y-2">{team.filter((u) => u.active && !u.deletedAt).map((u) => { const s = signed.get(u.id); return (
              <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <label className="flex items-center gap-3"><span className="w-36 truncate">{u.name}</span>
                  <input type="date" name={`signed_${u.id}`} max={today} defaultValue={s?.source === "paper" ? s.on : ""} className="rounded-md border border-slate-300 px-3 py-2 text-base sm:text-sm" /></label>
                <span className={`text-xs ${s ? "text-slate-500" : "text-amber-700"}`}>{s?.source === "ryzeos" ? `E-signed in RyzeOS ${date(azNoon(s.on))}` : s ? "Typed in" : `No signed date, so flat ${ratePct}%`}</span>
              </li>); })}</ul>
            <button className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white">Save dates</button>
          </form>
        </details>
      )}
    </div>
  );
}

/** A sales rep's name over their jobs when the list is sorted by rep. */
function SectionHead({ name, count, total }: { name: string; count: number; total: number }) {
  return (
    <h2 className="flex items-baseline gap-2 px-1 pt-3 font-semibold text-slate-900">{name}
      <span className="text-sm font-normal text-slate-500">{count} {count === 1 ? "job" : "jobs"}</span>
      <span className="ml-auto text-sm font-medium tabular-nums text-slate-600">{usd(total, 2)}</span></h2>
  );
}

/** A sub's invoice sent from the app: their rate-sheet lines, extras with photos, note, and Send back. */
function SubInvoiceCard({ inv, canSendBack }: { inv: { id: string; status: string; refNumber: string | null; note: string | null; lines: unknown; extras: unknown; lineTotal: unknown; extraTotal: unknown; total: unknown; submittedAt: Date; reviewNote: string | null }; canSendBack: boolean }) {
  const lines = inv.lines as InvoiceLine[], extras = inv.extras as InvoiceExtra[];
  return (
    <div className={`space-y-2 rounded-lg border px-3 py-2.5 text-sm ${inv.status === "returned" ? "border-red-200 bg-red-50" : "border-violet-200 bg-violet-50"}`}>
      <p className="font-medium text-slate-900">🧾 Their invoice{inv.refNumber ? ` #${inv.refNumber}` : ""} · sent {date(inv.submittedAt)}</p>
      <ul className="space-y-0.5">
        {lines.map((l, i) => <li key={i} className="flex justify-between gap-3"><span>{l.service ?? l.name} · {l.quantity} {l.unit ?? ""} × {usd(l.rate, 2)}</span><span className="tabular-nums">{usd(l.amount, 2)}</span></li>)}
        {extras.map((e, i) => (
          <li key={`x${i}`} className="rounded bg-white/70 px-2 py-1">
            <div className="flex justify-between gap-3 font-medium text-amber-900"><span>Extra: {e.description}</span><span className="tabular-nums">{usd(e.amount, 2)}</span></div>
            {e.photoIds.length > 0 && <div className="mt-1 flex flex-wrap gap-1.5">{e.photoIds.map((id) => (
              <a key={id} href={`/api/job-photos/${id}`} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/job-photos/${id}?thumb=1`} alt="Extra work photo" className="h-14 w-14 rounded object-cover" /></a>))}</div>}
          </li>))}
        <li className="flex justify-between gap-3 border-t border-violet-200 pt-1 font-semibold"><span>Invoice total{Number(inv.extraTotal) > 0 ? ` (rate sheet ${usd(Number(inv.lineTotal), 2)} + extras ${usd(Number(inv.extraTotal), 2)})` : ""}</span><span className="tabular-nums">{usd(Number(inv.total), 2)}</span></li>
      </ul>
      {inv.note && <p className="text-slate-700">Note: {inv.note}</p>}
      {inv.status === "returned" && <p className="text-red-800">Sent back: “{inv.reviewNote}”. Waiting for them to fix and resend.</p>}
      {canSendBack && (
        <details>
          <summary className="cursor-pointer text-xs font-medium text-red-700">Send back to fix</summary>
          <form action={sendBackSubInvoiceAction} className="mt-2 flex flex-wrap items-end gap-2">
            <input type="hidden" name="id" value={inv.id} />
            <label className="flex-1 text-xs text-slate-600">What do they need to fix?<input name="reason" required className="block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm" placeholder="e.g. Add a photo of the extra removal" /></label>
            <button className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white">Send back</button>
          </form>
        </details>)}
    </div>
  );
}
