import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { date, usd } from "@/lib/format";
import { BILL_STATUS, BILL_STYLE, canManageBills, canSeeBills } from "@/lib/vendor-bills";
import { billsEmail, inboundReady } from "@/lib/inbound-bills";
import { PickBillJob } from "@/components/vendor-bills";

const card = "bg-white rounded-xl border border-slate-200 p-5 space-y-3";

/** Vendor bills inbox: emailed bills that need a job, bills to check, and what counted automatically. */
export default async function BillsPage() {
  const session = await requireAccess("production");
  if (!canSeeBills(session.perms)) notFound();
  const manage = canManageBills(session.perms);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const sel = { id: true, number: true, status: true, source: true, total: true, billNumber: true, billDate: true, vendorName: true, emailFrom: true, emailSubject: true,
    matchNote: true, jobRef: true, poRef: true, readNote: true, mime: true, fileName: true, createdAt: true, approvedById: true,
    vendor: { select: { name: true } }, job: { select: { id: true, number: true, customer: { select: { displayName: true } } } } } as const;
  const [noJob, toCheck, auto, jobs] = await Promise.all([
    db.vendorBill.findMany({ where: { jobId: null }, orderBy: { createdAt: "desc" }, take: 100, select: sel }),
    db.vendorBill.findMany({ where: { jobId: { not: null }, status: { in: ["review", "failed", "reading"] } }, orderBy: { createdAt: "desc" }, take: 100, select: sel }),
    db.vendorBill.findMany({ where: { source: "email", status: "approved", approvedById: null, approvedAt: { gte: since } }, orderBy: { approvedAt: "desc" }, take: 50, select: sel }),
    manage ? db.job.findMany({ where: { jobberId: null, NOT: { stage: { is: { key: "cancelled" } } }, OR: [{ completedAt: null }, { completedAt: { gte: new Date(Date.now() - 180 * 86_400_000) } }] },
      orderBy: { number: "desc" }, take: 400, select: { id: true, number: true, title: true, customer: { select: { displayName: true } } } }) : [],
  ]);
  const name = (b: (typeof noJob)[number]) => b.vendor?.name ?? b.vendorName ?? (b.status === "reading" ? "Reading…" : "Vendor bill");
  const head = (b: (typeof noJob)[number]) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-semibold text-slate-900">{name(b)}</span>
      {b.billNumber && <span className="text-slate-500">#{b.billNumber}</span>}
      {b.billDate && <span className="text-slate-500">{date(b.billDate)}</span>}
      {b.source === "email" && <span className="text-xs text-slate-400">emailed</span>}
      <span className="ml-auto flex items-center gap-2">
        {Number(b.total) !== 0 && <span className="font-semibold tabular-nums">{usd(b.total, 2)}</span>}
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${BILL_STYLE[b.status] ?? ""}`}>{BILL_STATUS[b.status as keyof typeof BILL_STATUS] ?? b.status}</span>
      </span>
    </div>
  );
  const ready = inboundReady();

  return (
    <div className="space-y-4 max-w-4xl">
      <h1 className="text-2xl font-bold text-slate-900">Vendor bills</h1>
      <div className={`rounded-xl border px-5 py-4 text-sm ${ready ? "border-violet-200 bg-violet-50/60" : "border-amber-200 bg-amber-50"}`}>
        <p className="text-slate-800">Vendors can email bills to <b className="select-all">{billsEmail()}</b>. RyzeOS reads each PDF or photo, puts it on the right job and,
          when it matched by PO number and the numbers add up, counts it in the job&apos;s profit right away. Anything it isn&apos;t sure about waits here for the PM.</p>
        {!ready && <p className="mt-2 font-medium text-amber-900">Not connected yet: the email address needs to be set up in Resend and Netlify first (RESEND_WEBHOOK_SECRET is missing).</p>}
        <p className="mt-2 text-xs text-slate-500">Tip: ask vendors to put Ryze&apos;s PO number on every invoice. That&apos;s what lets a bill count without anyone checking it.</p>
      </div>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Needs a job <span className="text-sm font-normal text-slate-400">{noJob.length}</span></h2>
        {!noJob.length && <p className="text-sm text-slate-500">Nothing waiting. Every emailed bill found its job.</p>}
        <ul className="space-y-2">{noJob.map((b) => (
          <li key={b.id} className="rounded-lg border border-slate-200 px-3 py-3 space-y-2">
            {head(b)}
            {(b.emailFrom || b.emailSubject) && <p className="text-xs text-slate-500">{[b.emailFrom, b.emailSubject].filter(Boolean).join(" · ")}</p>}
            {(b.poRef || b.jobRef) && <p className="text-sm text-slate-700">On the bill: {[b.poRef && `PO ${b.poRef}`, b.jobRef].filter(Boolean).join(" · ")}</p>}
            {b.status === "failed" && b.readNote && <p className="text-sm text-red-800">{b.readNote}</p>}
            {b.matchNote && b.status !== "reading" && <p className="text-xs text-amber-800">{b.matchNote}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <a href={`/api/bills/${b.id}/file`} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-violet-700">{b.mime === "text/plain" ? "📧 Read the email" : b.mime === "application/pdf" ? "📄 Open the PDF" : "🖼️ Open the photo"}</a>
              {manage && b.status !== "reading" && <PickBillJob id={b.id} jobs={jobs.map((j) => ({ id: j.id, label: `#${j.number} · ${j.customer.displayName}${j.title ? ` · ${j.title}` : ""}` }))} />}
            </div>
          </li>))}</ul>
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">To check <span className="text-sm font-normal text-slate-400">{toCheck.length}</span></h2>
        {!toCheck.length && <p className="text-sm text-slate-500">No bills waiting for a check.</p>}
        <ul className="divide-y divide-slate-100">{toCheck.map((b) => (
          <li key={b.id}><Link href={`/jobs/${b.job!.id}#vendor-bills`} className="block py-3 hover:bg-slate-50">
            {head(b)}
            <p className="text-xs text-slate-500">Job #{b.job!.number} · {b.job!.customer.displayName}{b.matchNote ? ` · ${b.matchNote}` : ""}</p>
          </Link></li>))}</ul>
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">Counted automatically <span className="text-sm font-normal text-slate-400">last 30 days</span></h2>
        {!auto.length && <p className="text-sm text-slate-500">None yet.</p>}
        <ul className="divide-y divide-slate-100">{auto.map((b) => (
          <li key={b.id}><Link href={`/jobs/${b.job!.id}#vendor-bills`} className="block py-3 hover:bg-slate-50">
            {head(b)}
            <p className="text-xs text-slate-500">Job #{b.job!.number} · {b.job!.customer.displayName} · {b.matchNote}</p>
          </Link></li>))}</ul>
        <p className="text-xs text-slate-500">Something wrong? Open the job and tap Change it on the bill.</p>
      </section>
    </div>
  );
}
