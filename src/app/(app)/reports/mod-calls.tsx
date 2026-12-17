/** Reports › MOD calls: sales closed with a manager-on-duty call, their revenue, and who took the calls (David 2026-12-16). */
import Link from "next/link";
import { usd } from "@/lib/format";
import { modCallReport } from "@/lib/mod-report";
import type { ReportPeriod } from "@/lib/reports";
import { Card, Empty, Note, Row, Stat, Stats, Table } from "./ui";

const TZ = "America/Phoenix";
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });

export async function ModCallsSection({ p }: { p: ReportPeriod }) {
  const r = await modCallReport(p);
  const t = r.total;
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="Sales with a MOD call" value={t.mod} sub={`${t.modShare}% of ${t.sales} sales`} />
        <Stat tone="green" label="MOD call revenue" value={usd(t.modRevenue)} sub={`${t.modRevenueShare}% of ${usd(t.revenue)}`} />
        <Stat label="Avg sale with MOD" value={t.mod ? usd(t.modAvg) : "—"} sub={t.noMod ? `Without: ${usd(t.noModAvg)} (${t.noMod} sale${t.noMod === 1 ? "" : "s"})` : "No sales without one yet"} />
        <Stat tone={t.notAnswered ? "amber" : undefined} label="Not answered" value={t.notAnswered} sub={t.notAnswered ? `${usd(t.notAnsweredRevenue)} · reps still owe the answer` : "Every sale has an answer"} />
      </Stats>
      <Card title="Who took the MOD calls" note="Sales closed with each MOD manager's call. Change who's on the list in Settings › Users › MOD managers.">
        <Table head={["MOD person", "Sales", "Revenue", "Avg sale"]}>
          {r.byPerson.map((x) => <Row key={x.id} cells={[x.name, x.sales, usd(x.revenue), usd(x.avgSale)]} />)}
          {!r.byPerson.length && <Empty cols={4} text="No sales closed with a MOD call in this period." />}
        </Table>
      </Card>
      <Card title="By rep">
        <Table head={["Rep", "Sales", "With MOD", "MOD revenue", "Not answered"]}>
          {r.byRep.map((x) => <Row key={x.id} cells={[x.name, x.sales, `${x.mod} (${x.modShare}%)`, usd(x.modRevenue),
            x.notAnswered ? <span key="n" className="font-semibold text-amber-700">{x.notAnswered}</span> : 0]} />)}
          {!r.byRep.length && <Empty cols={5} text="No sales in this period." />}
        </Table>
      </Card>
      <Card title="Sales" note="Newest first. Tap a customer to see or change the answer.">
        <Table head={["Customer", "Signed", "Rep", "Total", "MOD call"]}>
          {r.list.map((x) => <Row key={x.id} cells={[
            <Link key="c" href={`/customers/${x.customerId}#checkins`} className="font-medium text-violet-700 hover:underline">{x.customer}</Link>,
            day(x.signedAt), x.rep, usd(x.total),
            x.mod === null ? <span key="m" className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Not answered</span>
              : x.mod ? <span key="m" className="rounded bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-900">📞 {x.modBy ?? "Yes"}</span> : "No"]} />)}
          {!r.list.length && <Empty cols={5} text="No sales in this period." />}
        </Table>
      </Card>
      <Note>
        A sale = a signed contract at its full total, on the day it was signed (same as the Sales report; voided and cancelled sales drop off). MOD call = the rep&apos;s answer
        after the sale (the Sold check-in, the pop-up after a contract is signed, or the MOD call box on the customer page). Test customers aren&apos;t counted.
      </Note>
    </div>
  );
}
