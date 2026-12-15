import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { CrewTabs } from "@/components/crew-tabs";
import { crewInvoiceList, STATUS_LABEL, subCrewFor, type InvoiceStatus } from "@/lib/sub-invoices";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: Date | null) => d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Phoenix" }) : "";
const PILL: Record<InvoiceStatus, string> = {
  not_ready: "bg-slate-100 text-slate-600", to_send: "bg-violet-100 text-violet-800", submitted: "bg-sky-100 text-sky-800",
  returned: "bg-red-100 text-red-800", approved: "bg-amber-100 text-amber-900", paid: "bg-green-100 text-green-800",
};
const ORDER: InvoiceStatus[] = ["returned", "to_send", "submitted", "approved", "paid", "not_ready"];

/** A sub's invoices: jobs ready to invoice first, then sent, approved and paid. */
export default async function CrewInvoicesPage() {
  const session = await requireAccess("projects");
  const crew = await subCrewFor(session.user.id);
  const jobs = crew ? await crewInvoiceList(crew.id) : [];
  const sorted = [...jobs].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.number - a.number);
  const owed = jobs.filter((j) => j.status === "submitted" || j.status === "approved").reduce((t, j) => t + (j.paid?.amount ?? j.total ?? 0), 0);
  return (
    <div className="max-w-3xl space-y-4">
      <CrewTabs active="invoices" invoices />
      {!crew ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Invoices are for subcontractors. If you&apos;re a sub, ask the office to set your crew up as one in Settings, then Crews.</p>
      ) : (<>
        <p className="text-sm text-slate-600">When you finish a job, tap it here to send your invoice. It&apos;s filled in from your rate sheet; add any extras with photos.{owed > 0 ? <> Waiting to be paid: <b>{usd(owed)}</b>.</> : null}</p>
        <ul className="space-y-2">
          {sorted.map((j) => {
            const open = j.status !== "not_ready";
            const body = (
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">{j.customer} <span className="text-xs font-normal text-slate-500">Job #{j.number}</span></p>
                  {j.address && <p className="truncate text-sm text-slate-500">{j.address}</p>}
                  <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${PILL[j.status]}`}>{STATUS_LABEL[j.status]}</span>
                  {j.status === "returned" && j.reviewNote && <p className="mt-1 text-sm text-red-800">“{j.reviewNote}”</p>}
                  {j.status === "paid" && j.paid?.at && <p className="mt-1 text-xs text-slate-500">Paid {day(j.paid.at)}{j.paid.method ? ` · ${j.paid.method}` : ""}</p>}
                  {j.status === "submitted" && j.submittedAt && <p className="mt-1 text-xs text-slate-500">Sent {day(j.submittedAt)}</p>}
                </div>
                <div className="shrink-0 text-right">
                  {(j.paid || j.total !== null) && <p className="font-semibold tabular-nums">{usd(j.paid?.amount ?? j.total!)}</p>}
                  {open && <p className="text-sm font-medium text-violet-700">{j.status === "to_send" ? "Send ›" : j.status === "returned" ? "Fix ›" : "View ›"}</p>}
                </div>
              </div>
            );
            return <li key={j.id}>{open
              ? <Link href={`/crew/invoices/${j.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 active:bg-slate-50">{body}</Link>
              : <div className="rounded-xl border border-slate-200 bg-white p-4 opacity-70">{body}</div>}</li>;
          })}
          {!sorted.length && <li className="py-8 text-center text-slate-500">No jobs yet.</li>}
        </ul>
      </>)}
    </div>
  );
}
