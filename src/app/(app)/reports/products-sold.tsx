/** Reports › Products sold: quantity of each price book item sold in the period (David 2026-12-16). */
import { productReportReps, productsSoldReport, type ProductRow } from "@/lib/products-report";
import type { ReportPeriod } from "@/lib/reports";
import { Card, Empty, Note, Row, Stat, Stats, Table } from "./ui";

const qty = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

function ProductTable({ rows, empty }: { rows: ProductRow[]; empty: string }) {
  return (
    <Table head={["Product", "Quantity sold", "Sales"]}>
      {rows.map((x) => <Row key={x.id ?? x.name + x.unit} cells={[
        <span key="n" className="block min-w-[9rem] max-w-[15rem] whitespace-normal sm:max-w-md">
          {x.name}{x.section && <span className="block text-xs font-normal text-slate-500">{x.section}</span>}
        </span>,
        <span key="q"><span className="font-semibold">{qty(x.quantity)}</span> <span className="text-slate-500">{x.unit}</span></span>, x.sales]} />)}
      {!rows.length && <Empty cols={3} text={empty} />}
    </Table>
  );
}

export async function ProductsSoldSection({ p, repId, pickRep, query }: { p: ReportPeriod; repId?: string; /** show the rep picker (team view) */ pickRep?: boolean; query?: Record<string, string> }) {
  const [r, reps] = await Promise.all([productsSoldReport(p, repId), pickRep ? productReportReps(p) : null]);
  const total = r.contracts + r.changeOrders;
  return (
    <div className="space-y-6">
      {reps && (
        <form action="/reports" className="flex flex-wrap items-center gap-2 text-sm">
          {Object.entries(query ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <label className="flex items-center gap-2 text-slate-600">Rep
            <select name="rep" defaultValue={repId ?? ""} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-900">
              <option value="">Everyone</option>
              {reps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
          <button className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white">Show</button>
        </form>
      )}
      <Stats>
        <Stat tone="dark" label="Products sold" value={r.products} sub="Different price book items" />
        <Stat label="Sales" value={r.contracts} sub="Signed contracts" />
        <Stat label="Change orders" value={r.changeOrders} sub="Signed add-ons" />
        <Stat tone={r.unlinked.length ? "amber" : undefined} label="Not in price book" value={r.unlinked.length} sub={r.unlinked.length ? "Lines typed in by hand" : "Every line is linked"} />
      </Stats>
      <Card title="By product" note="Most sold first. Quantity is in each item's own unit.">
        <ProductTable rows={r.linked} empty={total ? "None of the lines sold are linked to a price book item." : "No sales in this period."} />
      </Card>
      {r.unlinked.length > 0 && (
        <Card title="Not in the price book" note="Lines on signed sales that aren't linked to a price book item, by name.">
          <ProductTable rows={r.unlinked} empty="" />
        </Card>
      )}
      <Note>
        Counts what customers signed for: the approved option&apos;s lines (optional upgrades they didn&apos;t take are left out), on the day the contract was signed,
        plus signed change orders on the day they were approved. Voided and cancelled sales drop off, the same as the Sales report. Sales = how many contracts or change
        orders the item was on. ArcSite lines billed as one total use their real measured quantity. Test customers and Jobber history aren&apos;t counted.
      </Note>
    </div>
  );
}
