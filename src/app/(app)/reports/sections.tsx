/** One component per report. Each loads its own numbers from src/lib/reports.ts. */
import Link from "next/link";
import { repLabel } from "@/lib/leaderboard";
import { date, phone, usd } from "@/lib/format";
import {
  leadCostReport, leadSourceReport, monthLabel, moneyReport, productionReport, profitReport, reviewsReport, salesReport, setterReport, unconfirmedReport, type ReportPeriod,
} from "@/lib/reports";
import { Bars, Card, Empty, Note, Row, Stat, Stats, Table } from "./ui";
import { leadQualityReport, type QualRow } from "@/lib/qualify-report";

const pc = (n: number) => `${n}%`;
const money = (n: number | null) => (n === null ? "—" : usd(n));
const roi = (n: number | null) => (n === null ? "—" : `$${n.toFixed(2)}`);
/** Bars by month read best newest first on a phone. */
const recent = <T extends { month: string }>(m: T[]) => [...m].reverse();

export async function SalesSection({ p, meId, repId }: { p: ReportPeriod; meId: string; repId?: string }) {
  const r = await salesReport(p, repId);
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label={repId ? "My sales" : "Sold"} value={usd(r.total.revenue)} sub={`${r.total.sales} sale${r.total.sales === 1 ? "" : "s"}`} />
        <Stat label="Close rate" value={pc(r.total.closeRate)} sub={`${r.total.sales} of ${r.total.sits} sits`} />
        <Stat label="Average sale" value={r.total.sales ? usd(r.total.avgSale) : "—"} />
        <Stat label="Sits" value={r.total.sits} sub="Sales appointments that happened" />
      </Stats>
      {!repId && (
        <Card title="By rep" note="The same numbers as the leaderboard.">
          <Table head={["Rep", "Sold", "Sales", "Sits", "Close rate", "Avg sale"]}>
            {r.rows.map((x) => <Row key={x.id} highlight={x.id === meId} cells={[repLabel(x), usd(x.revenue), x.sales, x.sits, pc(x.closeRate), x.sales ? usd(x.avgSale) : "—"]} />)}
            {!r.rows.length && <Empty cols={6} text="No sales reps yet." />}
          </Table>
        </Card>
      )}
      <Card title="By month">
        <Table head={["Month", "Sold", "Sales", "Sits", "Close rate", "Avg sale"]}>
          {recent(r.months).map((m) => <Row key={m.month} cells={[monthLabel(m.month), usd(m.revenue), m.sales, m.sits, pc(m.closeRate), m.sales ? usd(m.avgSale) : "—"]} />)}
        </Table>
      </Card>
      <Note>
        A sale counts on the day its contract is signed, at the full contract total. It comes off every total if the contract is voided, the deal moves to Cancelled or
        Closed Lost, or the project moves to Cancelled. Close rate = sales ÷ sits; a sit is a sales appointment that already happened and wasn&apos;t cancelled or a no-show.
        {r.carried.sales > 0 && <> Includes {r.carried.sales} sales ({usd(r.carried.revenue)}) carried over from the old commission app, so these match the leaderboard.</>}
        {" "}Jobber history isn&apos;t counted.
      </Note>
    </div>
  );
}

export async function SettersSection({ p, setterId }: { p: ReportPeriod; setterId?: string }) {
  const [r, u] = await Promise.all([setterReport(p, setterId), setterId ? null : unconfirmedReport(p)]);
  const t = r.total;
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label={setterId ? "Appointments I set" : "Appointments set"} value={t.set} sub={t.upcoming ? `${t.upcoming} still coming up` : undefined} />
        <Stat label="Sat" value={t.sat} sub={`${pc(t.sitRate)} of those that happened`} />
        <Stat label="Sold" value={t.sold} sub={`${pc(t.closeRate)} of sits`} />
        <Stat label="Sold revenue" value={usd(t.revenue)} />
      </Stats>
      {!setterId && (
        <Card title="By setter">
          <Table head={["Setter", "Set", "Sat", "Sit rate", "No-show", "Cancelled", "Upcoming", "Sold", "Close rate", "Revenue"]}
            foot={r.rows.length > 1 ? <Row foot cells={["Everyone", t.set, t.sat, pc(t.sitRate), t.noShow, t.cancelled, t.upcoming, t.sold, pc(t.closeRate), usd(t.revenue)]} /> : undefined}>
            {r.rows.map((x) => <Row key={x.id} cells={[x.name, x.set, x.sat, pc(x.sitRate), x.noShow, x.cancelled, x.upcoming, x.sold, pc(x.closeRate), usd(x.revenue)]} />)}
            {!r.rows.length && <Empty cols={10} text="No appointments were booked in this period." />}
          </Table>
        </Card>
      )}
      {u && (
        <Card title="⚠ Unconfirmed issued" note="Sales appointments in this period, by appointment day: the ones sent without the customer confirming, next to the confirmed ones. Sit rate leaves out ones still coming up or cancelled.">
          <Table head={["", "Appointments", "Sat", "Sit rate", "No-show", "Cancelled", "Upcoming", "Sold", "Close rate"]}>
            <Row cells={["Unconfirmed issued", u.unconfirmed.issued, u.unconfirmed.sat, pc(u.unconfirmed.sitRate), u.unconfirmed.noShow, u.unconfirmed.cancelled, u.unconfirmed.upcoming, u.unconfirmed.sold, pc(u.unconfirmed.closeRate)]} />
            <Row cells={["Confirmed", u.confirmed.issued, u.confirmed.sat, pc(u.confirmed.sitRate), u.confirmed.noShow, u.confirmed.cancelled, u.confirmed.upcoming, u.confirmed.sold, pc(u.confirmed.closeRate)]} />
          </Table>
        </Card>
      )}
      {setterId && t.set > 0 && (
        <Stats>
          <Stat label="No-shows" value={t.noShow} /><Stat label="Cancelled" value={t.cancelled} /><Stat label="Coming up" value={t.upcoming} /><Stat label="Close rate" value={pc(t.closeRate)} />
        </Stats>
      )}
      <Note>
        Counts sales appointments booked in this period (by the day they were booked), credited to the deal&apos;s setter: whoever booked it, or the brand ambassador for
        event leads. Sat = the appointment happened and wasn&apos;t cancelled or a no-show. Sit rate leaves out appointments still coming up. Sold = that deal has a signed
        sale that still counts, whenever it signed.
      </Note>
    </div>
  );
}

export async function SourcesSection({ p, canEdit }: { p: ReportPeriod; canEdit: boolean }) {
  const r = await leadSourceReport(p);
  const t = r.total;
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="New leads" value={t.leads} />
        <Stat label="Sold from them" value={usd(t.revenue)} sub={`${t.sold} sale${t.sold === 1 ? "" : "s"}`} />
        <Stat label="Spend" value={usd(t.spend)} sub={t.costPerLead !== null ? `${usd(t.costPerLead)} per lead` : undefined} />
        <Stat label="Back per $1 spent" value={roi(t.roi)} sub={t.costPerSale !== null ? `${usd(t.costPerSale)} per sale` : undefined} />
      </Stats>
      <Card title="By lead source" right={canEdit ? <Link href={`/reports/spend?month=${r.months[r.months.length - 1] ?? ""}`} className="rounded-lg bg-violet-700 px-3 py-2 text-sm font-medium text-white">Enter ad spend</Link> : undefined}>
        <Table head={["Source", "Leads", "Sat", "Sold", "Close rate", "Revenue", "Spend", "Per lead", "Per sale", "Back per $1"]}
          foot={<Row foot cells={["All sources", t.leads, t.sat, t.sold, pc(t.closeRate), usd(t.revenue), usd(t.spend), money(t.costPerLead), money(t.costPerSale), roi(t.roi)]} />}>
          {r.rows.map((x) => (
            <Row key={x.id ?? "none"} cells={[x.name, x.leads, x.sat, x.sold, pc(x.closeRate), usd(x.revenue),
              <span key="s">{usd(x.spend)}{x.boothFees > 0 && <span className="block text-xs text-slate-500">incl. {usd(x.boothFees)} booth fees</span>}
                {x.syncedSpend !== 0 && <span className="block text-xs text-blue-700">{usd(x.syncedSpend)} from {x.syncedFrom === "meta" ? "Meta" : "Google Ads"}</span>}
                {x.typedIgnored > 0 && <span className="block text-xs text-slate-400">typed {usd(x.typedIgnored)} not used</span>}</span>,
              money(x.costPerLead), money(x.costPerSale), roi(x.roi)]} />))}
          {!r.rows.length && <Empty cols={10} text="No leads in this period." />}
        </Table>
      </Card>
      <Note>
        Leads that came in during this period, by the lead source on the deal (or on the customer if the deal has none), and what came of them: sat = had a sales
        appointment that happened; sold and revenue = signed sales that still count, whenever they signed. Spend = what was entered for each month this period touches
        (spend is entered by the month, so a custom date range counts whole months), plus booth fees from the Events page for events in the period.
        &ldquo;Back per $1&rdquo; = revenue ÷ spend. Leads imported from Jobber aren&apos;t counted.
      </Note>
      {r.google.coveredMonths.length > 0 && (
        <Note>
          <b>From Google Ads:</b> for {r.google.coveredMonths.map(monthLabel).join(", ")}, Google LSA and Google Ads spend is Google&apos;s own number (synced every night,
          for the exact days of this period) instead of the typed box, so it isn&apos;t counted twice. LSA average per charged lead:{" "}
          {r.google.lsa.map((m) => `${monthLabel(m.month)} ${m.avg !== null ? `${usd(m.avg, 2)} (${m.charged} charged, ${m.credited} credited back)` : "no charged leads yet"}`).join("; ")}.
          {r.google.lsaCredited > 0 && (
            <span className="mt-1 block rounded-md bg-amber-50 px-2 py-1 text-amber-900" data-testid="lsa-credit-flag">
              ⚠ {r.google.lsaCredited} LSA lead{r.google.lsaCredited === 1 ? " was" : "s were"} credited back this period (an <b>estimated</b> {usd(r.google.lsaEstCredits, 2)} at the
              month&apos;s average; Google doesn&apos;t give exact per-lead prices). Google doesn&apos;t say whether its spend number already takes credits out, so RyzeOS
              does <b>not</b> subtract them: the spend above is exactly what Google reports. Check Google&apos;s billing for the credit amounts.
            </span>)}
        </Note>
      )}
      {r.google.zoneProblem && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="google-zone-flag">
          ⚠ Google Ads figures aren&apos;t used for this period: {r.google.zoneProblem}. Spend here is only what was typed in.
        </p>
      )}
      {r.meta.coveredMonths.length > 0 && (
        <Note>
          <b>From Meta:</b> for {r.meta.coveredMonths.map(monthLabel).join(", ")}, the spend for the lead source picked in Settings is Meta&apos;s own number for the
          picked ad account (every day of those months confirmed by Meta&apos;s account total, for the exact days of this period) instead of the typed box, so it
          isn&apos;t counted twice. Meta reports spend per campaign per day, not per lead.
          {r.meta.settlingMonths.length > 0 && <span className="mt-1 block text-amber-900" data-testid="meta-settling">{r.meta.settlingMonths.map(monthLabel).join(", ")}: Meta keeps revising the last ~28 days, so these numbers may still change at the next pull.</span>}
        </Note>
      )}
      {r.meta.zoneProblem && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="meta-zone-flag">
          ⚠ Meta figures aren&apos;t used for this period: {r.meta.zoneProblem}. The Meta lead source&apos;s spend here is only what was typed in.
        </p>
      )}
      {r.meta.accountId && !r.meta.leadSourceId && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="meta-no-source">
          ⚠ Meta spend is pulled but not used: pick which lead source it belongs to in Settings › Integrations › Meta ad spend. Until then the typed spend is used.
        </p>
      )}
      {r.meta.gapMonths.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="meta-gap-flag">
          ⚠ {r.meta.gapMonths.map(monthLabel).join(", ")}: some days weren&apos;t fully pulled from Meta (a pull failed, or it was switched off),
          so these months use the typed Meta spend instead of Meta&apos;s.
        </p>
      )}
      {r.google.gapMonths.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="google-gap-flag">
          ⚠ {r.google.gapMonths.map(monthLabel).join(", ")}: some days weren&apos;t fully pulled from Google (a pull failed, or Google was switched off or disconnected),
          so these months use the typed spend instead of Google&apos;s.
        </p>
      )}
    </div>
  );
}

export async function MoneySection({ p }: { p: ReportPeriod }) {
  const r = await moneyReport(p);
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="Sold" value={usd(r.sold)} sub={`${r.soldCount} signed contract${r.soldCount === 1 ? "" : "s"}`} />
        <Stat label="Invoiced" value={usd(r.invoiced)} sub={`${r.invoiceCount} invoice${r.invoiceCount === 1 ? "" : "s"}`} />
        <Stat tone="green" label="Collected" value={usd(r.collected)} sub={r.byMethod.map(([k, v]) => `${k} ${usd(v)}`).join(" · ") || "No payments"} />
        <Stat tone="amber" label="Owed to us today" value={usd(r.owedTotal)} sub={`${usd(r.owedCustomer)} customers · ${usd(r.owedGoodleap)} GoodLeap`} />
      </Stats>
      <Card title="By month">
        <Table head={["Month", "Sold", "Invoiced", "Collected"]}>
          {recent(r.months).map((m) => <Row key={m.month} cells={[monthLabel(m.month), usd(m.sold), usd(m.invoiced), usd(m.collected)]} />)}
        </Table>
      </Card>
      <Card title="Who owes us money" note="As of today, whatever period is picked above. GoodLeap-financed jobs are shown apart, since GoodLeap pays once the job is finished and submitted for funding.">
        <div className="grid gap-3 sm:grid-cols-2">
          {[["Customers (card, check, cash)", r.customerAging], ["Waiting on GoodLeap", r.goodleapAging]].map(([label, rows]) => (
            <Table key={label as string} head={[label as string, "Owed", "Invoices"]}>
              {(rows as typeof r.customerAging).map((b) => <Row key={b.label} cells={[b.label, usd(b.amount), b.count]} />)}
            </Table>))}
        </div>
        <Table head={["Customer", "Invoice", "Job", "Owed", "Days late", "Due", "Paid by"]}>
          {[...r.owed].sort((a, b) => b.daysLate - a.daysLate || b.balance - a.balance).map((x) => (
            <Row key={x.id} cells={[<Link key="c" href={`/customers/${x.customerId}`} className="text-violet-700 underline">{x.customer}</Link>,
              <Link key="i" href={`/invoices/${x.id}`} className="text-violet-700 underline">#{x.number}</Link>, x.job ? `#${x.job}` : "—", usd(x.balance, 2),
              x.daysLate > 0 ? <span key="d" className={x.daysLate > 60 ? "font-semibold text-red-700" : x.daysLate > 30 ? "text-amber-700" : ""}>{x.daysLate}</span> : "—",
              x.due ? date(x.due) : "When job is finished", x.goodleap ? "GoodLeap" : "Customer"]} />))}
          {!r.owed.length && <Empty cols={7} text="Nobody owes anything right now." />}
        </Table>
      </Card>
      <Note>
        Sold = contracts signed in the period (full total; voided or cancelled sales don&apos;t count). Invoiced = invoices sent in the period (not drafts or voided); each
        job&apos;s invoice is made for the full price when the contract is signed. Collected = payments received in the period, by the date received; GoodLeap funding counts
        only once the office records it. The job&apos;s invoice isn&apos;t late until the job is finished. Days late count from the due date in Arizona time. Jobber invoices
        and their payments aren&apos;t counted, and neither are payments on voided invoices.
      </Note>
    </div>
  );
}

export async function ProductionSection({ p }: { p: ReportPeriod }) {
  const r = await productionReport(p);
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="Jobs finished" value={r.finished} sub={usd(r.finishedValue)} />
        <Stat label="Open jobs today" value={r.open.jobs} sub={usd(r.open.value)} />
        <Stat label="Signed → install day" value={r.avgToInstall === null ? "—" : `${r.avgToInstall} days`} sub="Average, jobs finished in the period" />
        <Stat label="Signed → finished" value={r.avgToFinish === null ? "—" : `${r.avgToFinish} days`} sub="Average, jobs finished in the period" />
      </Stats>
      <Card title="Jobs in each stage today">
        <Table head={["Stage", "Jobs", "Contract value", "Avg days in stage"]}>
          {r.byStage.map((s) => <Row key={s.key} cells={[<span key="n" className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.name}</span>, s.jobs, usd(s.value), s.jobs ? s.avgDaysInStage : "—"]} />)}
        </Table>
      </Card>
      <Card title="Jobs finished by month">
        <Bars rows={recent(r.months).map((m) => ({ label: monthLabel(m.month), value: m.finished, sub: usd(m.value), color: "#0d9488" }))} format={(n) => String(n)} />
      </Card>
      <Card title="Jobs finished in this period">
        <Table head={["Job", "Customer", "Value", "Signed", "Install day", "Finished", "Days to install", "Days to finish"]}>
          {r.rows.map((j) => <Row key={j.id} cells={[<Link key="j" href={`/jobs/${j.id}`} className="text-violet-700 underline">#{j.number}</Link>, j.customer, usd(j.value), date(j.signedAt), date(j.installAt), date(j.completedAt), j.toInstall ?? "—", j.toFinish ?? "—"]} />)}
          {!r.rows.length && <Empty cols={8} text="No jobs were finished in this period." />}
        </Table>
      </Card>
      <Note>
        Finished = the job moved to Completed/Payment Pending in the period (cancelled jobs left out). Install day is the date the rep picked with the customer. Days are
        Arizona calendar days. Jobs imported from Jobber aren&apos;t counted.
      </Note>
    </div>
  );
}

export async function ProfitSection({ p }: { p: ReportPeriod }) {
  const r = await profitReport(p);
  const t = r.total;
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="Profit" value={usd(t.profit)} sub={`${pc(t.margin)} margin on ${usd(t.price)}`} />
        <Stat label="Materials" value={usd(t.materials)} />
        <Stat label="Crew pay" value={usd(t.crewPay)} sub={t.other ? `+ ${usd(t.other)} other expenses` : undefined} />
        <Stat label="Commission + GoodLeap fee" value={usd(t.commission + t.fee)} sub={`${usd(t.commission)} + ${usd(t.fee)}`} />
      </Stats>
      {r.estimates > 0 && <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{r.estimates} job{r.estimates === 1 ? " has" : "s have"} a number that isn&apos;t final yet (see the last column). Those use what the numbers say it should be until the PM finalizes it.</p>}
      <Card title="Jobs finished in this period">
        <Table head={["Job", "Customer", "Price", "Materials", "Crew pay", "Commission", "GoodLeap fee", "Other", "Profit", "Margin", "Not final yet"]}
          foot={r.rows.length > 1 ? <Row foot cells={["All jobs", "", usd(t.price), usd(t.materials), usd(t.crewPay), usd(t.commission), usd(t.fee), usd(t.other), usd(t.profit), pc(t.margin), ""]} /> : undefined}>
          {r.rows.map((j) => (
            <Row key={j.id} cells={[<Link key="j" href={`/jobs/${j.id}`} className="text-violet-700 underline">#{j.number}</Link>, j.customer, usd(j.price),
              <span key="mat" className={j.materialsFinal ? "" : "text-amber-700"}>{usd(j.materials)}</span>,
              <span key="c" className={j.crewFinal ? "" : "text-amber-700"}>{usd(j.crewPay)}</span>,
              <span key="m" className={j.commissionFinal ? "" : "text-amber-700"}>{usd(j.commission)}</span>,
              j.financed ? (j.feePct === null ? "?" : `${usd(j.fee)} (${j.feePct}%)`) : "—", j.other ? usd(j.other) : "—",
              <span key="p" className={j.profit < 0 ? "font-semibold text-red-700" : "font-semibold"}>{usd(j.profit)}</span>, pc(j.margin),
              <span key="n" className="whitespace-normal text-left text-xs text-amber-800">{j.notes.join(" · ")}</span>]} />))}
          {!r.rows.length && <Empty cols={11} text="No jobs were finished in this period." />}
        </Table>
      </Card>
      <Note>
        Jobs finished in the period. Price = the signed contract total. Materials = each purchase order (not cancelled) at its approved vendor bill, or at the PO&apos;s quantity × unit cost until a bill is approved, plus approved vendor bills that aren&apos;t for a PO (dump fees, store runs). Crew pay = the
        sub payouts the PM finalized, or the rate sheet amount less deductions until then. Commission = the rep payout the PM finalized, or the rep&apos;s rate × the contract less
        deductions until then, plus the month-end true-up. GoodLeap fee = the plan&apos;s dealer fee % × the amount financed (the loan amount, or the contract less the deposit). Other = extra costs typed on the job page&apos;s Profit card. Amber numbers aren&apos;t final yet.
        Jobs imported from Jobber aren&apos;t counted.
      </Note>
    </div>
  );
}

const starText = (n: number | null) => (n === null ? "—" : `${n.toFixed(1)} ★`);

export async function ReviewsSection({ p }: { p: ReportPeriod }) {
  const r = await reviewsReport(p);
  const t = r.total;
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="Requests sent" value={t.sent} sub="Handed to NiceJob after a job" />
        <Stat label="Reviews received" value={t.received} sub={`${t.five} five-star`} />
        <Stat label="Response rate" value={pc(t.rate)} sub="Reviews ÷ requests sent" />
        <Stat tone="amber" label="Average stars" value={starText(t.avg)} />
      </Stats>
      {(r.notSent.switchedOff + r.notSent.skipped + r.notSent.expired) > 0 && (
        <p className="rounded-xl bg-white px-4 py-3 text-sm text-slate-600 ring-1 ring-slate-200">Not sent this period: <b>{r.notSent.switchedOff}</b> switched off for the customer,
          {" "}<b>{r.notSent.skipped}</b> skipped (no email, or turned off in Settings), <b>{r.notSent.expired}</b> never picked up by Zapier.</p>
      )}
      <Card title="By rep" note="Requests and reviews for jobs each rep sold.">
        <Table head={["Rep", "Requests sent", "Reviews", "Response rate", "Avg stars", "5-star"]}>
          {r.rows.map((x) => <Row key={x.id ?? "none"} cells={[x.name, x.sent, x.received, x.sent ? pc(x.rate) : "—", starText(x.avg), x.five]} />)}
          {!r.rows.length && <Empty cols={6} text="No review requests or reviews in this period." />}
        </Table>
      </Card>
      <Card title="By month">
        <Table head={["Month", "Requests sent", "Reviews", "Response rate", "Avg stars", "5-star"]}>
          {recent(r.months).map((m) => <Row key={m.month} cells={[monthLabel(m.month), m.sent, m.received, m.sent ? pc(m.rate) : "—", starText(m.avg), m.five]} />)}
        </Table>
      </Card>
      {t.received > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Stars"><Bars rows={r.stars.map((x) => ({ label: `${x.stars} ★`, value: x.count, color: "#f59e0b" }))} format={(n) => String(n)} /></Card>
          <Card title="Where"><Bars rows={r.sources.map((x) => ({ label: x.source, value: x.count }))} format={(n) => String(n)} /></Card>
        </div>
      )}
      <Card title="Latest reviews">
        {r.recent.length ? (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">{r.recent.map((x) => (
            <li key={x.id} className="px-4 py-3">
              <p><span className="text-amber-500">{"★".repeat(x.rating)}<span className="text-slate-300">{"★".repeat(5 - x.rating)}</span></span>
                {" "}<b className="text-slate-900">{x.reviewerName ?? "Someone"}</b>
                <span className="text-slate-500"> · {x.source ?? "NiceJob"} · {date(x.reviewedAt)}</span>
                {x.customer && <Link href={`/customers/${x.customer.id}`} className="ml-1 text-violet-700 hover:underline">{x.customer.displayName}</Link>}
                {x.job && <Link href={`/jobs/${x.job.id}`} className="ml-1 text-slate-500 hover:underline">Job #{x.job.number}</Link>}</p>
              {x.text && <p className="mt-0.5 line-clamp-3 text-slate-600">{x.text}</p>}
            </li>))}</ul>
        ) : <p className="rounded-xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">No reviews in this period yet. They come in from NiceJob through Zapier (Settings › Google reviews).</p>}
      </Card>
      <Note>
        A request counts on the day it was handed to NiceJob; tests from Settings aren&apos;t counted. A review counts on the day it was left, whatever the stars, and is matched
        to the customer by email, then phone, then name, and to the rep who sold their job. Response rate compares the two in the same period, so a review that comes in early next
        month counts next month.
      </Note>
    </div>
  );
}

const QUAL_HEAD = ["Leads", "Bad data", "Sat", "Sold", "Close rate", "Revenue", "Avg sale"];
const qualCells = (x: QualRow) => [x.leads, x.badData ? <span key="b" className="font-semibold text-red-700">{x.badData}</span> : 0, x.sat, x.sold, pc(x.closeRate), usd(x.revenue), x.sold ? usd(x.avgSale) : "—"];
const azShort = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" });

/** Lead quality (David, 2026-12-05): lead form qualifying answers vs. what sold, and the reps' no-sale check-ins. */
export async function LeadQualitySection({ p }: { p: ReportPeriod }) {
  const { leads: l, checkins: c } = await leadQualityReport(p);
  const table = (title: string, first: string, rows: QualRow[], note?: string) => (
    <Card title={title} note={note}>
      <Table head={[first, ...QUAL_HEAD]}>
        {rows.map((x) => <Row key={x.label} cells={[x.label, ...qualCells(x)]} />)}
        {!rows.length && <Empty cols={8} text="No answers yet in this period." />}
      </Table>
    </Card>
  );
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="New leads" value={l.total.leads} sub={`${l.asked} with qualifying answers${l.total.badData ? ` · 🚫 ${l.total.badData} bad data` : ""}`} />
        <Stat tone="amber" label="⭐ Qualified" value={l.qualified.leads} sub={`${pc(l.total.leads ? Math.round((l.qualified.leads / l.total.leads) * 1000) / 10 : 0)} of leads`} />
        <Stat label="Qualified close rate" value={pc(l.qualified.closeRate)} sub={`${l.qualified.sold} of ${l.qualified.sat} sits`} />
        <Stat label="Everyone else" value={pc(l.notQualified.closeRate)} sub={`${l.notQualified.sold} of ${l.notQualified.sat} sits`} />
      </Stats>
      {table("Qualified vs. not", "Group", [l.qualified, l.notQualified], "Qualified = 0–6 month timeline, gave a budget, and both decision makers can be at the appointment.")}
      {table("By lead source and ad", "Source · campaign / ad", l.campaigns, "The exact campaign or ad each lead came from (from HighLevel or the lead form). Bad data = closed after a call as a wrong or disconnected number or fake info. Sat = had a sales appointment that ran.")}
      {table("By timeline", "Timeline", l.timeline)}
      {table("By estimated budget", "Budget", l.budget)}
      {table("Both decision makers", "Decision makers", l.decisionMakers)}
      {table("By project", "Project", l.projects, "A lead that picked more than one project counts once in each.")}
      <div className="grid gap-6 lg:grid-cols-2">
        {table("Homeowner", "Homeowner", l.homeowner)}
        {table("Paying with", "Paying with", l.financing)}
      </div>

      <h2 className="border-t border-slate-200 pt-6 text-xl font-bold text-slate-900">Appointments that didn&apos;t close</h2>
      <Stats>
        <Stat tone="dark" label="No-sale check-ins" value={c.noSale} sub={`of ${c.ran} appointments that ran`} />
        <Stat label="Both decision makers there" value={c.noSale ? pc(Math.round((c.bothThere / c.noSale) * 1000) / 10) : "—"} sub={`${c.notBoth} without both`} />
        <Stat label="Follow-up scheduled" value={c.noSale ? pc(Math.round((c.followUps / c.noSale) * 1000) / 10) : "—"} sub={c.avgLikelihood !== null ? `Avg ${c.avgLikelihood}/5 likely to close` : undefined} />
        <Stat tone={c.missing ? "amber" : undefined} label="Check-ins missing" value={c.missing} sub={c.unmarked ? `${c.unmarked} never marked Ran or No-show` : c.avgQuoted !== null ? `Avg quoted ${usd(c.avgQuoted)}` : "Over, not signed, no check-in"} />
      </Stats>
      <Card title="Top objections">
        {c.objections.length ? <Bars labelWidth="13rem" rows={c.objections.map((o) => ({ label: o.label, value: o.count, sub: pc(Math.round((o.count / c.noSale) * 1000) / 10) }))} format={(n) => String(n)} />
          : <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">No no-sale check-ins in this period yet.</p>}
      </Card>
      <Card title="By rep" note="Ran = sales appointments marked Ran. Sold = signed, or the rep checked in as sold. Missing = over and not signed, with no check-in (never marked Ran counts too).">
        <Table head={["Rep", "Ran", "Sold", "No sale", "Missing", "Both DMs there", "Follow-ups"]}>
          {c.reps.map((r) => <Row key={r.id} cells={[r.name, r.ran, r.sold, r.noSale, r.missing ? <span key="m" className="font-semibold text-amber-700">{r.missing}</span> : 0,
            r.noSale ? `${r.bothThere} of ${r.noSale}` : "—", r.noSale ? `${r.followUps} of ${r.noSale}` : "—"]} />)}
          {!c.reps.length && <Empty cols={7} text="No appointments ran in this period." />}
        </Table>
      </Card>
      <Card title="No-sale deals to chase" note="Most likely to close first, then the biggest quote.">
        <Table head={["Customer", "Rep", "Ran", "Objection", "Both DMs", "Follow-up", "Quoted", "Likely"]}>
          {c.list.slice(0, 50).map((x) => <Row key={x.id} cells={[
            <Link key="c" href={`/customers/${x.customerId}`} className="font-medium text-violet-700 hover:underline">{x.customer}{x.signedSince && <span className="ml-1 text-xs text-green-700">signed since</span>}</Link>,
            x.rep, azShort(x.ranAt), <span key="o" className="inline-block max-w-[16rem] truncate align-bottom" title={x.note ?? undefined}>{x.objection}{x.note ? ` · ${x.note}` : ""}</span>,
            x.bothThere == null ? "—" : x.bothThere ? "Yes" : "No", x.followUpAt ? azShort(x.followUpAt) : "None", x.quoted ? usd(x.quoted) : "—", x.likelihood ? `${x.likelihood}/5` : "—"]} />)}
          {!c.list.length && <Empty cols={8} text="No no-sale check-ins in this period yet." />}
        </Table>
      </Card>
      {c.missingList.length > 0 && (
        <Card title="Still waiting on a check-in" note="The appointment is over, it didn't sign, and the rep hasn't said how it went. Their RyzeOS stays locked on the debrief until they do.">
          <Table head={["Customer", "Rep", "Appointment", "Marked"]}>
            {c.missingList.map((x) => <Row key={x.id} cells={[<Link key="c" href={`/customers/${x.customerId}`} className="font-medium text-violet-700 hover:underline">{x.customer}</Link>, x.rep, azShort(x.ranAt),
              x.marked ? "Ran" : <span key="m" className="font-semibold text-amber-700">Never marked</span>]} />)}
          </Table>
        </Card>
      )}
      <Note>
        Top half: leads that came in during this period, grouped by the answers on the lead form (Book New Lead, Event sign-up, or the Qualifying card on the customer page&apos;s Debrief tab).
        Sat = had a sales appointment that happened; sold and revenue = signed sales that still count, whenever they signed; close rate = sold ÷ sat.
        Bottom half: sales appointments marked Ran in this period and the rep&apos;s check-in. Jobber history and test customers aren&apos;t counted.
      </Note>
    </div>
  );
}

export async function LeadCostsSection({ p }: { p: ReportPeriod }) {
  const r = await leadCostReport(p);
  const t = r.total;
  const shown = r.rows.slice(0, 500);
  const cost = (x: (typeof r.rows)[number]) => x.cost === null ? (x.basis === "lsa_uncertain" || x.basis === "lsa_no_record" ? <span key="c" className="font-semibold text-amber-700">?</span> : "—") : x.basis === "lsa_avg" ? <span key="c">{usd(x.cost, 2)} <span className="text-xs font-normal text-slate-500">avg</span></span> : usd(x.cost, 2);
  return (
    <div className="space-y-6">
      {r.google.zoneProblem && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="google-zone-flag">
          ⚠ Google Ads and LSA data aren&apos;t used for this period: {r.google.zoneProblem}. Costs below come only from typed spend, and Google&apos;s LSA leads aren&apos;t matched.
        </p>
      )}
      {r.meta.zoneProblem && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="meta-zone-flag">
          ⚠ Meta figures aren&apos;t used for this period: {r.meta.zoneProblem}. Meta leads below share only the typed spend, as plain source averages.
        </p>
      )}
      <Stats>
        <Stat tone="dark" label="Leads" value={t.leads} sub={`${t.costed} with a cost`} />
        {t.uncertain > 0 && <Stat tone="amber" label="LSA uncertain" value={t.uncertain} sub="No cost given; check the source" />}
        <Stat label="Cost of these leads" value={usd(t.cost)} sub={t.costed ? `${usd(t.cost / t.costed, 2)} each on average` : undefined} />
        <Stat label="Sat" value={t.sat} />
        <Stat label="Sold" value={t.sold} />
      </Stats>
      <Card title="Lead by lead" note={r.rows.length > shown.length ? `Showing the newest ${shown.length} of ${r.rows.length}. Download the spreadsheet for all of them.` : undefined}>
        <Table head={["Customer", "Came in", "Source", "Campaign / ad", "Cost", "How the cost was worked out", "Sat", "Sold", "Revenue"]}>
          {shown.map((x) => (
            <Row key={x.oppId} cells={[<Link key="n" href={`/customers/${x.customerId}`} className="text-violet-700 underline">{x.customer}</Link>, x.day, x.source,
              <span key="cp" className="block max-w-[16rem] truncate text-left">{x.campaign ?? "—"}</span>, cost(x),
              <span key="b" className="text-xs text-slate-600">{x.basisLabel}{x.lsaType ? ` · LSA ${x.lsaType.toLowerCase().replace(/_/g, " ")}` : ""}</span>,
              x.sat ? "Yes" : "—", x.sold ? "Yes" : "—", x.revenue ? usd(x.revenue) : "—"]} />))}
          {!r.rows.length && <Empty cols={9} text="No leads in this period." />}
        </Table>
      </Card>
      {r.unmatched.length > 0 && (
        <Card title="Google LSA leads not tied to a deal" note="LSA leads Google logged in this period that RyzeOS couldn't tie to exactly one Google LSA deal, and why. Fix the deal's source, or check GoHighLevel for leads with no customer.">
          <Table head={["Name", "Came in", "Phone", "Type", "Charged", "Why not tied"]}>
            {r.unmatched.map((u) => (
              <Row key={u.googleId} cells={[u.customerId ? <Link key="n" href={`/customers/${u.customerId}`} className="text-violet-700 underline">{u.name ?? "No name"}</Link> : u.name ?? "No name",
                u.receivedAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }), u.phone ? phone(u.phone) : "—",
                (u.leadType ?? "").toLowerCase().replace(/_/g, " ") || "—", u.creditState === "CREDITED" ? "Credited back" : u.charged ? "Yes" : "No",
                <span key="w" className="text-xs text-slate-600">{u.reason}</span>]} />))}
          </Table>
        </Card>
      )}
      <Note>
        One row per lead that came in during this period. <b>Google LSA</b>: Google doesn&apos;t give the price of each LSA lead, so a charged LSA lead shows the
        month&apos;s <b>average</b> (LSA spend that month ÷ leads Google charged); a lead Google didn&apos;t charge shows $0, and one Google credited back shows $0 with
        &ldquo;Credited back&rdquo; (the month&apos;s spend isn&apos;t reduced for it, so these rows can add up to less than the spend). LSA leads are tied to
        Google&apos;s records by phone number, one lead to one deal, and only to deals marked Google LSA within 14 days. When that isn&apos;t clear (two deals, two
        leads, or no source picked) the row shows <b>?</b> with no cost instead of a guess, and the lead is listed below with the reason. <b>Google Ads</b>: when a deal marked Google Ads has a campaign that matches a Google Ads campaign, it&apos;s that
        campaign&apos;s spend that month ÷ its leads. <b>Meta</b>: Meta gives no price per lead, so a Meta lead always shows an <b>average</b>, labelled as one. Leads whose campaign matches a Meta
        campaign split that campaign&apos;s spend; the other Meta leads split what&apos;s left of the Meta source&apos;s spend for the period. Every other lead shares what&apos;s <b>left</b> of its source&apos;s spend after those campaign- and
        LSA-matched leads (uncertain leads count in the split but get no cost), so the same dollars are never counted twice and the rows never add up
        to more than the spend. Shares are rounded down to the cent. No spend, or none left: — (never $0).
      </Note>
    </div>
  );
}
