/** The report on screen as a spreadsheet (CSV). Same numbers and the same permissions as the Reports page. */
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import {
  AGING, REPORT_TABS, leadCostReport, leadSourceReport, monthLabel, moneyReport, productionReport, profitReport, reportPeriod, reportTabsFor,
  reviewsReport, salesReport, setterReport, type ReportTab,
} from "@/lib/reports";
import { repLabel } from "@/lib/leaderboard";
import { leadQualityReport } from "@/lib/qualify-report";
import { modCallReport } from "@/lib/mod-report";
import { onTimeReport } from "@/lib/on-time-report";
import { productsSoldReport } from "@/lib/products-report";
import { FLAG_WORDS, lateWords, startVia, VIA_WORDS } from "@/lib/appointment-start";

export const dynamic = "force-dynamic";

type Cell = string | number | null | undefined | Date;
function cell(v: Cell): string {
  if (v === null || v === undefined) return "";
  let s = v instanceof Date ? v.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }) : typeof v === "number" ? String(Math.round(v * 100) / 100) : v;
  // Stop spreadsheet apps from running a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const csv = (rows: Cell[][]) => rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

async function build(tab: ReportTab, p: ReturnType<typeof reportPeriod>, me: { id: string; roleKey: string }, rep?: string): Promise<Cell[][]> {
  const blank: Cell[] = [];
  const productRows = async (repId?: string): Promise<Cell[][]> => {
    const r = await productsSoldReport(p, repId);
    return [["Product", "Section", "Quantity sold", "Unit", "Sales", "In price book"],
      ...[...r.linked, ...r.unlinked].map((x) => [x.name, x.section, x.quantity, x.unit, x.sales, x.id ? "Yes" : "No"])];
  };
  if (tab === "products") return productRows(rep || undefined);
  if (tab === "sales" || tab === "mine") {
    const out: Cell[][] = [];
    if (tab === "sales" || me.roleKey === "sales_rep") {
      const r = await salesReport(p, tab === "mine" ? me.id : undefined);
      if (tab === "sales") out.push(["Rep", "Sold ($)", "Sales", "Sits", "Close rate (%)", "Avg sale ($)"], ...r.rows.map((x) => [repLabel(x), x.revenue, x.sales, x.sits, x.closeRate, x.sales ? x.avgSale : null]), blank);
      out.push(["Month", "Sold ($)", "Sales", "Sits", "Close rate (%)", "Avg sale ($)"], ...r.months.map((m) => [monthLabel(m.month), m.revenue, m.sales, m.sits, m.closeRate, m.sales ? m.avgSale : null]),
        ["Total", r.total.revenue, r.total.sales, r.total.sits, r.total.closeRate, r.total.sales ? r.total.avgSale : null]);
    }
    if (tab === "mine" && me.roleKey !== "sales_rep") {
      const r = await setterReport(p, me.id);
      out.push(["Appointments set", "Sat", "Sit rate (%)", "No-show", "Cancelled", "Upcoming", "Sold", "Close rate (%)", "Revenue ($)"],
        [r.total.set, r.total.sat, r.total.sitRate, r.total.noShow, r.total.cancelled, r.total.upcoming, r.total.sold, r.total.closeRate, r.total.revenue]);
    }
    if (tab === "mine" && me.roleKey === "sales_rep") out.push(blank, ...(await productRows(me.id)));
    return out;
  }
  if (tab === "reviews") {
    const r = await reviewsReport(p);
    return [["Rep", "Requests sent", "Reviews", "Response rate (%)", "Avg stars", "5-star"], ...r.rows.map((x) => [x.name, x.sent, x.received, x.rate, x.avg, x.five]), blank,
      ["Month", "Requests sent", "Reviews", "Response rate (%)", "Avg stars", "5-star"], ...r.months.map((m) => [monthLabel(m.month), m.sent, m.received, m.rate, m.avg, m.five]),
      ["Total", r.total.sent, r.total.received, r.total.rate, r.total.avg, r.total.five], blank,
      ["Date", "Stars", "Reviewer", "Source", "Customer", "Job", "Review"], ...r.recent.map((x) => [x.reviewedAt, x.rating, x.reviewerName, x.source, x.customer?.displayName, x.job?.number, x.text])];
  }
  if (tab === "setters") {
    const r = await setterReport(p);
    return [["Setter", "Set", "Sat", "Sit rate (%)", "No-show", "Cancelled", "Upcoming", "Sold", "Close rate (%)", "Revenue ($)"],
      ...r.rows.map((x) => [x.name, x.set, x.sat, x.sitRate, x.noShow, x.cancelled, x.upcoming, x.sold, x.closeRate, x.revenue]),
      ["Everyone", r.total.set, r.total.sat, r.total.sitRate, r.total.noShow, r.total.cancelled, r.total.upcoming, r.total.sold, r.total.closeRate, r.total.revenue]];
  }
  if (tab === "mod") {
    const r = await modCallReport(p);
    const t = r.total;
    const d = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
    return [["", "Sales", "Revenue ($)"], ["With a MOD call", t.mod, t.modRevenue], ["Without", t.noMod, t.noModRevenue], ["Not answered", t.notAnswered, t.notAnsweredRevenue], ["All sales", t.sales, t.revenue], blank,
      ["MOD person", "Sales", "Revenue ($)", "Avg sale ($)"], ...r.byPerson.map((x) => [x.name, x.sales, x.revenue, x.avgSale]), blank,
      ["Rep", "Sales", "With MOD", "MOD share (%)", "MOD revenue ($)", "Not answered"], ...r.byRep.map((x) => [x.name, x.sales, x.mod, x.modShare, x.modRevenue, x.notAnswered]), blank,
      ["Customer", "Sold (deposit in)", "Rep", "Total ($)", "MOD call", "MOD person"], ...r.list.map((x) => [x.customer, d(x.signedAt), x.rep, x.total, x.mod === null ? "Not answered" : x.mod ? "Yes" : "No", x.modBy])];
  }
  if (tab === "ontime") {
    const r = await onTimeReport(p);
    if (!r) return [["No start times yet"]];
    const t = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
    return [["Rep", "Appointments", "Started", "On time", "Late", "Avg minutes late", "Most minutes late", "Skipped Start", "Location flags", "Not started"],
      ...r.rows.map((x) => [x.name, x.appts, x.started, x.onTime, x.late, x.avgLate, x.worst, x.skipped, x.flagged, x.notStarted]), blank,
      ["Customer", "Rep", "Booked", "Started", "Result", "How", "Saved with no signal", "Miles from address", "Flag"],
      ...r.list.map((x) => [x.customer, x.rep, t(x.startAt), x.startedAt ? t(x.startedAt) : null, x.startedAt ? lateWords(x.startAt, x.startedAt) : "Not started",
        x.startedAt ? VIA_WORDS[startVia(x.via ?? "button")] : null, x.offline ? "Yes" : null, x.miles, x.flag ? FLAG_WORDS[x.flag] : null])];
  }
  if (tab === "quality") {
    const { leads: l, checkins: c } = await leadQualityReport(p);
    const head = ["Leads", "Bad data", "Sat", "Sold", "Close rate (%)", "Revenue ($)"];
    const part = (title: string, rows: { label: string; leads: number; badData: number; sat: number; sold: number; closeRate: number; revenue: number }[]): Cell[][] =>
      [[title, ...head], ...rows.map((x) => [x.label, x.leads, x.badData, x.sat, x.sold, x.closeRate, x.revenue]), blank];
    return [
      ...part("Qualified", [l.qualified, l.notQualified, l.total]), ...part("Lead source · campaign / ad", l.campaigns), ...part("Timeline", l.timeline), ...part("Budget", l.budget),
      ...part("Both decision makers", l.decisionMakers), ...part("Project", l.projects), ...part("Homeowner", l.homeowner), ...part("Paying with", l.financing),
      ["Objection", "No-sale check-ins"], ...c.objections.map((o) => [o.label, o.count]), blank,
      ["Rep", "Ran", "Sold", "No sale", "Missing check-in", "Both DMs there", "Follow-ups"], ...c.reps.map((r) => [r.name, r.ran, r.sold, r.noSale, r.missing, r.bothThere, r.followUps]), blank,
      ["No-sale customer", "Rep", "Ran", "Objection", "Details", "Both DMs there", "Follow-up", "Price quoted ($)", "Likelihood (1-5)"],
      ...c.list.map((x) => [x.customer, x.rep, x.ranAt, x.objection, x.note, x.bothThere == null ? null : x.bothThere ? "Yes" : "No", x.followUpAt, x.quoted, x.likelihood]),
    ];
  }
  if (tab === "sources") {
    const r = await leadSourceReport(p);
    return [["Source", "Leads", "Sat", "Sold", "Close rate (%)", "Revenue ($)", "Spend ($)", "of which booth fees ($)", "of which synced from Google Ads / Meta ($)", "Typed spend not used ($)", "Cost per lead ($)", "Cost per sale ($)", "Revenue per $1 spent"],
      ...r.rows.map((x) => [x.name, x.leads, x.sat, x.sold, x.closeRate, x.revenue, x.spend, x.boothFees, x.syncedSpend, x.typedIgnored, x.costPerLead, x.costPerSale, x.roi]),
      ["All sources", r.total.leads, r.total.sat, r.total.sold, r.total.closeRate, r.total.revenue, r.total.spend, null, null, null, r.total.costPerLead, r.total.costPerSale, r.total.roi]];
  }
  if (tab === "leads") {
    const r = await leadCostReport(p);
    return [["Customer", "Came in", "Source", "Campaign / ad", "Cost ($)", "How the cost was worked out", "LSA lead type", "Sat", "Sold", "Revenue ($)"],
      ...r.rows.map((x) => [x.customer, x.day, x.source, x.campaign, x.cost, x.basisLabel, x.lsaType, x.sat ? "Yes" : "No", x.sold ? "Yes" : "No", x.revenue]),
      ["All leads", null, null, null, r.total.cost, null, null, r.total.sat, r.total.sold, null], blank,
      ["Google LSA leads not tied to a deal"], ["Name", "Came in", "Phone", "Type", "Charged", "Why not tied"],
      ...r.unmatched.map((u) => [u.name, u.receivedAt.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }), u.phone, u.leadType, u.creditState === "CREDITED" ? "Credited back" : u.charged ? "Yes" : "No", u.reason])];
  }
  if (tab === "money") {
    const r = await moneyReport(p);
    return [["Month", "Sold ($)", "Invoiced ($)", "Collected ($)"], ...r.months.map((m) => [monthLabel(m.month), m.sold, m.invoiced, m.collected]), ["Total", r.sold, r.invoiced, r.collected], blank,
      ["Owed today", "Customers ($)", "GoodLeap ($)"], ...AGING.map((a, i) => [a, r.customerAging[i].amount, r.goodleapAging[i].amount]), ["Total", r.owedCustomer, r.owedGoodleap], blank,
      ["Customer", "Invoice", "Job", "Invoice total ($)", "Owed ($)", "Due", "Days late", "Paid by"],
      ...r.owed.map((x) => [x.customer, x.number, x.job, x.total, x.balance, x.due ?? "When job is finished", x.daysLate, x.goodleap ? "GoodLeap" : "Customer"])];
  }
  if (tab === "production") {
    const r = await productionReport(p);
    return [["Stage (today)", "Jobs", "Contract value ($)", "Avg days in stage"], ...r.byStage.map((s) => [s.name, s.jobs, s.value, s.jobs ? s.avgDaysInStage : null]), blank,
      ["Job", "Customer", "Value ($)", "Signed", "Install day", "Finished", "Days to install", "Days to finish"],
      ...r.rows.map((j) => [j.number, j.customer, j.value, j.signedAt, j.installAt, j.completedAt, j.toInstall, j.toFinish]),
      ["Average", null, null, null, null, null, r.avgToInstall, r.avgToFinish]];
  }
  const r = await profitReport(p);
  return [["Job", "Customer", "Finished", "Price ($)", "Materials ($)", "Crew pay ($)", "Commission ($)", "GoodLeap fee (%)", "GoodLeap fee ($)", "Other expenses ($)", "Profit ($)", "Margin (%)", "Not final yet"],
    ...r.rows.map((j) => [j.number, j.customer, j.completedAt, j.price, j.materials, j.crewPay, j.commission, j.financed ? j.feePct : null, j.fee, j.other, j.profit, j.margin, j.notes.join("; ")]),
    ["Total", null, null, r.total.price, r.total.materials, r.total.crewPay, r.total.commission, null, r.total.fee, r.total.other, r.total.profit, r.total.margin, null]];
}

export async function GET(req: Request) {
  const s = await getSession();
  if (!s) return new Response("Not found", { status: 404 });
  const url = new URL(req.url);
  const tabs = reportTabsFor(s.perms);
  const tab = url.searchParams.get("tab") as ReportTab;
  if (!tabs.includes(tab)) return new Response("Not found", { status: 404 });
  const p = reportPeriod(url.searchParams.get("period") ?? undefined, url.searchParams.get("from") ?? undefined, url.searchParams.get("to") ?? undefined);
  const rows = await build(tab, p, { id: s.user.id, roleKey: s.user.role.key }, url.searchParams.get("rep") ?? undefined);
  await audit(s.user.id, "Report", tab, "download", { period: p.label }).catch(() => {});
  const name = `ryzeos-${REPORT_TABS[tab].toLowerCase().replace(/[^a-z]+/g, "-")}-${p.fromDay ?? "all"}-to-${p.toDay}.csv`;
  return new Response("﻿" + csv([[`${REPORT_TABS[tab]} · ${p.label} · Arizona time · RyzeOS records only (Jobber history not counted)`], [], ...rows]),
    { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "Content-Disposition": `attachment; filename="${name}"` } });
}
