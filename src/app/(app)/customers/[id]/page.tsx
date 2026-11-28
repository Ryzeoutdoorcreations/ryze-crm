import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { usd, date, phone } from "@/lib/format";
import { FinancingCard } from "@/components/financing-card";
import Link from "next/link";
import { createQuote } from "../../quotes/actions";
import { CustomerAppointments } from "@/components/customer-appointments";
import { TasksPanel } from "@/components/tasks-panel";
import { TextBox } from "@/components/text-box";
import { textingReady } from "@/lib/texting";
import { NewInvoiceForm } from "@/components/new-invoice-form";
import { INVOICE_STATUS, STATUS_STYLE } from "@/lib/invoices";
import { arcsiteProjectUrl, arcsiteReady } from "@/lib/arcsite";
import { createArcsiteProjectAction } from "./arcsite-actions";

async function addNote(formData: FormData) {
  "use server";
  const session = await requireAccess("customers", "edit");
  const { user } = session;
  const customerId = String(formData.get("customerId"));
  await assertCustomer(session, customerId);
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return;
  const a = await db.activity.create({ data: { type: "note", body, customerId, userId: user.id } });
  await audit(user.id, "activity", a.id, "create", { customerId });
  revalidatePath(`/customers/${customerId}`);
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="bg-white rounded-xl border border-slate-200 p-5">
    <h2 className="font-semibold text-slate-900 mb-3">{title}</h2>
    {children}
  </section>
);

/** Same card, but it folds open and closed. */
const Collapsible = ({ title, count, open, children }: { title: string; count: number; open?: boolean; children: React.ReactNode }) => (
  <details open={open} className="group bg-white rounded-xl border border-slate-200 p-5">
    <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-slate-900">
      <span className="text-slate-400 transition-transform group-open:rotate-90">▶</span>{title}
      <span className="text-sm font-normal text-slate-400">{count}</span>
    </summary>
    <div className="mt-3">{children}</div>
  </details>
);

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ appt?: string; apptSaved?: string; apptError?: string; finok?: string; finerror?: string }> }) {
  const session = await requireAccess("customers");
  const { perms } = session;
  const { id } = await params;
  await assertCustomer(session, id);
  const sp = await searchParams;
  const c = await db.customer.findUnique({
    where: { id },
    include: {
      properties: true, leadSource: true,
      opportunities: { include: { stage: true, owner: true }, orderBy: { createdAt: "desc" } },
      quotes: { orderBy: { number: "desc" } },
      jobs: { include: { stage: true }, orderBy: { number: "desc" } },
      invoices: { orderBy: { number: "desc" } },
      activities: { where: { type: { not: "note" } }, include: { user: true }, orderBy: { occurredAt: "desc" }, take: 50 },
    },
  });
  if (!c) notFound();
  const recordings = await db.callRecording.findMany({ where: { customerId: c.id }, orderBy: { createdAt: "desc" }, take: 20, include: { appointment: { select: { startAt: true } } } });
  const notes = await db.activity.findMany({ where: { customerId: c.id, type: "note" }, include: { user: { select: { name: true } } }, orderBy: { occurredAt: "desc" }, take: 100 });
  // Ready-made texts: next appointment confirmation, running late, and a review ask.
  const nextAppt = await db.appointment.findFirst({ where: { customerId: c.id, status: { in: ["scheduled", "confirmed"] }, startAt: { gte: new Date() } }, orderBy: { startAt: "asc" }, include: { assignedTo: { select: { name: true } } } });
  const first = c.displayName.split(/[ /&]/)[0];
  const textTemplates: [string, string][] = [
    ...(nextAppt ? [["Confirm appointment", `Hi ${first}, this is Ryze Outdoor Creations confirming your design appointment on ${nextAppt.startAt.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${nextAppt.assignedTo ? ` with ${nextAppt.assignedTo.name.split(" ")[0]}` : ""}. Reply YES to confirm or let us know if you need a different time.`] as [string, string]] : []),
    ["Running late", `Hi ${first}, this is Ryze Outdoor Creations. We're running about 15 minutes behind, sorry for the wait! We'll be there shortly.`],
    ["Thank you / review", `Hi ${first}, thank you for choosing Ryze Outdoor Creations! If you're happy with your project, a quick Google review would mean a lot to our team.`],
  ];
  const arcIds = [...new Set([...c.opportunities.map((o) => o.arcsiteProjectId), ...c.quotes.map((q) => q.arcsiteProjectId)].filter(Boolean) as string[])];
  const arcLinks: Record<string, string> = Object.fromEntries(await Promise.all(arcIds.map(async (pid) => [pid, await arcsiteProjectUrl(pid)] as const)));
  const balance = c.invoices.reduce((s, i) => s + Number(i.balance), 0);
  const lifetime = c.invoices.filter((i) => i.status !== "void").reduce((s, i) => s + Number(i.paid), 0);
  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{c.displayName}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {[phone(c.phone), c.email, c.leadSource?.name && `Source: ${c.leadSource.name}`].filter(Boolean).join(" · ")}
        </p>
        <div className="flex flex-wrap gap-2 mt-2">{c.tags.map((t) => <span key={t} className="text-xs rounded bg-slate-200 px-2 py-0.5">{t}</span>)}</div>
        {c.phone && can(perms, "customers", "edit") && <div className="mt-3"><TextBox customerId={c.id} phone={phone(c.phone) ?? c.phone} ready={textingReady()} templates={textTemplates} /></div>}
      </div>
      {can(perms, "scheduling") && (
        <CustomerAppointments customerId={c.id} focusId={sp.appt} canEdit={can(perms, "scheduling", "edit")} canPickRep={!session.user.role.ownRecordsOnly}
          back={`/customers/${c.id}${sp.appt ? `?appt=${sp.appt}` : ""}`} saved={!!sp.apptSaved} error={sp.apptError} />
      )}
      <TasksPanel customer={{ id: c.id, name: c.displayName }} />
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-500">Outstanding balance</p><p className="text-xl font-semibold tabular-nums">{usd(balance, 2)}</p></div>
        <div className="bg-white rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-500">Lifetime paid</p><p className="text-xl font-semibold tabular-nums">{usd(lifetime, 2)}</p></div>
        <div className="bg-white rounded-xl border border-slate-200 p-4"><p className="text-xs text-slate-500">Quotes / jobs</p><p className="text-xl font-semibold tabular-nums">{c.quotes.length} / {c.jobs.length}</p></div>
      </div>
      {arcsiteReady() && (() => {
        const open = c.opportunities.filter((o) => !o.stage.isLost);
        const projects = [...new Map([...c.opportunities.filter((o) => o.arcsiteProjectId).map((o) => [o.arcsiteProjectId!, o.title] as const),
          ...c.quotes.filter((q) => q.arcsiteProjectId).map((q) => [q.arcsiteProjectId!, q.title ?? "ArcSite project"] as const)])];
        return (
          <Section title="ArcSite">
            {projects.length ? <ul className="space-y-2 text-sm">{projects.map(([pid, title]) => (
              <li key={pid} className="flex flex-wrap items-center gap-3"><span className="flex-1">{title} <span className="text-xs text-slate-500">· project {pid}</span></span>
                {arcLinks[pid] ? <a href={arcLinks[pid]} target="_blank" rel="noreferrer" className="rounded-md bg-violet-700 px-4 py-2 font-medium text-white">Open in ArcSite</a>
                  : <span className="text-xs text-slate-500">In ArcSite, search for {c.displayName}</span>}</li>))}</ul>
              : <p className="text-sm text-slate-500">No ArcSite project yet. One is made automatically when a sales appointment is booked.</p>}
            {!projects.length && open.length > 0 && can(perms, "quotes", "create") && (
              <form action={createArcsiteProjectAction} className="mt-3"><input type="hidden" name="customerId" value={c.id} />
                <button className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium">Create ArcSite project now</button></form>)}
          </Section>);
      })()}
      <Section title="Properties">
        {c.properties.length ? <ul className="text-sm space-y-1">{c.properties.map((p) => <li key={p.id}>{[p.street1, p.street2, p.city, p.state, p.zip].filter(Boolean).join(", ")}{p.isBilling && <span className="ml-2 text-xs text-slate-500">billing</span>}</li>)}</ul>
          : <p className="text-sm text-slate-500">No property on file yet.</p>}
      </Section>
      <Section title="Opportunities">
        <ul className="text-sm divide-y divide-slate-100">{c.opportunities.map((o) => (
          <li key={o.id} className="py-2 flex flex-wrap gap-2 justify-between"><span>{o.title}</span>
            <span className="flex gap-3 items-center"><span className="tabular-nums">{usd(o.value)}</span>
              <span className="text-xs rounded-full px-2 py-0.5 text-white" style={{ background: o.stage.color }}>{o.stage.name}</span></span></li>))}
        </ul>
      </Section>
      <Section title="Quotes">
        {can(perms, "quotes", "create") && (
          <form action={createQuote} className="flex gap-2 mb-3">
            <input type="hidden" name="customerId" value={c.id} />
            <input name="title" placeholder="Project title, e.g. Backyard turf and pavers" className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <button className="rounded-md bg-violet-700 text-white px-4 text-sm">New quote</button>
          </form>
        )}
        <div className="overflow-x-auto"><table className="w-full text-sm"><tbody>{c.quotes.map((q) => (
          <tr key={q.id} className="border-t border-slate-100"><td className="py-1.5 pr-3 text-slate-500">#{q.number}</td><td className="py-1.5 pr-3"><Link href={`/quotes/${q.id}`} className="hover:text-violet-700">{q.title ?? "Untitled"}</Link></td>
            <td className="py-1.5 pr-3">{q.status}</td><td className="py-1.5 pr-3">{date(q.createdAt)}</td><td className="py-1.5 text-right tabular-nums">{usd(q.total, 2)}</td></tr>))}
        </tbody></table></div>
      </Section>
      <Section title="Jobs">
        <ul className="text-sm divide-y divide-slate-100">{c.jobs.map((j) => <li key={j.id} className="py-2 flex justify-between gap-2">
          {can(perms, "production") ? <Link href={`/jobs/${j.id}`} className="hover:text-violet-700">#{j.number} {j.title}</Link> : <span>#{j.number} {j.title}</span>}
          <span className="text-slate-500">{j.stage?.name} · {usd(j.contractValue)}</span></li>)}</ul>
        {!c.jobs.length && <p className="text-sm text-slate-500">No jobs yet. A job is created when a deal is won.</p>}
      </Section>
      {can(perms, "financials") && <Section title="Invoices">
        <ul className="text-sm divide-y divide-slate-100">{c.invoices.map((i) => <li key={i.id} className="py-2 flex justify-between gap-2">
          <Link href={`/invoices/${i.id}`} className="hover:text-violet-700">#{i.number} {i.subject}</Link>
          <span className="text-slate-500 flex gap-2 items-center"><span className={`text-xs rounded px-2 py-0.5 ${STATUS_STYLE[i.status] ?? ""}`}>{INVOICE_STATUS[i.status] ?? i.status}</span>{usd(i.total, 2)} · balance {usd(i.balance, 2)}</span></li>)}</ul>
        {!c.invoices.length && <p className="text-sm text-slate-500 mb-3">No invoices yet.</p>}
        {can(perms, "financials", "create") && <div className="mt-3"><NewInvoiceForm customerId={c.id} back={`/customers/${c.id}`} defaultKind="standard" /></div>}
        {can(perms, "financials", "create") && c.jobs.length > 0 && <p className="mt-2 text-xs text-slate-500">To bill against a job (and see what is left to bill), open the job first.</p>}
      </Section>}
      <Collapsible title="Notes" count={notes.length} open>
        {can(perms, "customers", "edit") && (
          <form action={addNote} className="flex gap-2 mb-3">
            <input type="hidden" name="customerId" value={c.id} />
            <textarea name="body" rows={2} placeholder="Add a note about this client" className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <button className="rounded-md bg-slate-900 text-white px-4 text-sm">Save</button>
          </form>
        )}
        {notes.length ? (
          <ul className="text-sm space-y-3">{notes.map((n) => (
            <li key={n.id} className="rounded-lg bg-amber-50/60 border border-amber-100 px-3 py-2">
              <p className="whitespace-pre-wrap text-slate-800">{n.body}</p>
              <p className="mt-1 text-xs text-slate-500">{n.user?.name ?? "System"} · {n.occurredAt.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</p>
            </li>))}
          </ul>
        ) : <p className="text-sm text-slate-500">No notes yet.</p>}
      </Collapsible>
      {can(perms, "financials") && <FinancingCard customerId={c.id} back={`/customers/${c.id}`} ok={sp.finok} error={sp.finerror}
        canLink={can(perms, "financials", "create") || can(perms, "financials", "edit")} canInstall={can(perms, "financials", "edit") || can(perms, "production", "edit")} />}
      {recordings.length > 0 && (
        <Collapsible title="Sales recordings (Siro)" count={recordings.length}>
          <ul className="space-y-3 text-sm">{recordings.map((r) => (
            <li key={r.id} className="rounded-lg border border-slate-100 p-3">
              <div className="flex flex-wrap items-center gap-2"><b className="text-slate-900">{r.title ?? "Recording"}</b>
                <span className="text-slate-500">{date(r.appointment?.startAt ?? r.recordedAt ?? r.createdAt)}{r.durationMs ? ` · ${Math.round(r.durationMs / 60_000)} min` : ""}</span>
                {r.link && <a href={r.link} target="_blank" rel="noreferrer" className="ml-auto text-violet-700 hover:underline">Listen in Siro ↗</a>}</div>
              {r.summary && <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.summary}</p>}
              {Array.isArray(r.details) && r.details.length > 0 && (
                <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">{(r.details as { name: string; value: string }[]).map((d, i) => (
                  <div key={i} className="flex gap-1"><dt className="text-slate-500">{d.name}:</dt><dd className="text-slate-800">{d.value}</dd></div>))}</dl>)}
            </li>))}</ul>
        </Collapsible>
      )}
      <Collapsible title="Activity" count={c.activities.length}>
        <ul className="text-sm space-y-2">{c.activities.map((a) => <li key={a.id}><span className="text-slate-500">{date(a.occurredAt)} · {a.user?.name ?? "System"} · {a.type.replaceAll("_", " ")}</span><p className="whitespace-pre-wrap">{a.body}</p></li>)}</ul>
        {!c.activities.length && <p className="text-sm text-slate-500">No activity yet.</p>}
      </Collapsible>
    </div>
  );
}
