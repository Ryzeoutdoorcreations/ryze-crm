import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { optionTotals, applyDiscount } from "@/lib/quote-math";
import { usd, date } from "@/lib/format";

// Public customer page for a quote. No login; the unguessable token is the key.

const UNIT: Record<string, string> = { EACH: "", SQFT: " sq ft", LINFT: " lin ft", HOUR: " hr" };

async function moveOpp(opportunityId: string | null, key: string) {
  if (!opportunityId) return;
  const stage = await db.pipelineStage.findUnique({ where: { pipeline_key: { pipeline: "SALES", key } } });
  if (stage) await db.opportunity.update({ where: { id: opportunityId }, data: { stageId: stage.id, stageEnteredAt: new Date() } });
}

async function respond(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const q = await db.quote.findUnique({ where: { publicToken: token } });
  if (!q || ["approved", "converted", "archived"].includes(q.status)) redirect(`/q/${token}`);
  if (q.expiresAt && q.expiresAt < new Date()) redirect(`/q/${token}`);
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0] ?? null;
  if (formData.get("intent") === "changes") {
    const message = String(formData.get("message") ?? "").trim().slice(0, 2000);
    await db.quote.update({ where: { id: q.id }, data: { status: "changes_requested" } });
    await db.activity.create({ data: { type: "quote_changes_requested", body: `${name || "Customer"} asked for changes on quote #${q.number}: ${message}`, customerId: q.customerId, opportunityId: q.opportunityId } });
    await moveOpp(q.opportunityId, "follow_up");
    await audit(null, "quote", q.id, "customer_changes_requested", { name, ip });
  } else {
    const optionId = String(formData.get("optionId"));
    const option = await db.quoteOption.findFirst({ where: { id: optionId, quoteId: q.id } });
    if (!option || !name) redirect(`/q/${token}?error=1`);
    const addOns = formData.getAll("addOn").map(String);
    await db.$transaction([
      db.quoteOption.updateMany({ where: { quoteId: q.id }, data: { selected: false } }),
      db.quoteOption.update({ where: { id: option.id }, data: { selected: true } }),
      db.quoteLineItem.updateMany({ where: { optionId: option.id, isOptional: true, id: { in: addOns } }, data: { isOptional: false } }),
      db.quote.update({ where: { id: q.id }, data: { status: "approved", approvedAt: new Date(), approvedOptionId: option.id, approvedByName: name } }),
    ]);
    await db.activity.create({ data: { type: "quote_approved", body: `${name} approved ${option.name} on quote #${q.number}${addOns.length ? ` with ${addOns.length} add-on(s)` : ""}`, customerId: q.customerId, opportunityId: q.opportunityId } });
    await moveOpp(q.opportunityId, "contract_pending");
    await audit(null, "quote", q.id, "customer_approved", { name, ip, optionId: option.id, addOns });
  }
  redirect(`/q/${token}`);
}

export default async function PublicQuote({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const { token } = await params;
  const { error } = await searchParams;
  const q = await db.quote.findUnique({ where: { publicToken: token }, include: { customer: true, property: true,
    options: { orderBy: { order: "asc" }, include: { lineItems: { orderBy: { order: "asc" } } } } } });
  if (!q) notFound();
  if (!q.viewedAt) {
    await db.quote.update({ where: { id: q.id }, data: { viewedAt: new Date(), status: q.status === "sent" ? "viewed" : q.status } });
    await db.activity.create({ data: { type: "quote_viewed", body: `Customer opened quote #${q.number}`, customerId: q.customerId, opportunityId: q.opportunityId } });
  }
  const done = ["approved", "converted"].includes(q.status);
  const expired = !done && q.expiresAt && q.expiresAt < new Date();
  const discount = Number(q.discount);
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <header>
          <p className="text-xs font-semibold tracking-widest text-violet-700 uppercase">Ryze Outdoor Creations</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">{q.title ?? `Quote #${q.number}`}</h1>
          <p className="text-sm text-slate-600 mt-1">Prepared for {q.customer.displayName}{q.property?.street1 && ` · ${q.property.street1}, ${q.property.city ?? ""}`} · Quote #{q.number} · {date(q.sentAt ?? q.createdAt)}{q.expiresAt && ` · Valid until ${date(q.expiresAt)}`}</p>
        </header>
        {done && <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-green-900">Thank you{q.approvedByName ? `, ${q.approvedByName}` : ""}! This quote was approved on {date(q.approvedAt)}. We&apos;ll be in touch about your contract and schedule.</div>}
        {q.status === "changes_requested" && <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-amber-900">Thanks, we got your change request and will send an updated quote.</div>}
        {expired && <div className="rounded-lg bg-slate-100 border border-slate-200 p-4">This quote has expired. Please contact us for updated pricing.</div>}
        {error && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">Please choose an option and type your name to approve.</div>}
        <form action={respond} className="space-y-4">
          <input type="hidden" name="token" value={token} />
          {q.options.map((o) => {
            const t = optionTotals(o.lineItems);
            const { total } = applyDiscount(t.price, discount);
            return (
              <section key={o.id} className={`bg-white rounded-xl border p-5 ${q.approvedOptionId === o.id ? "border-green-500" : "border-slate-200"}`}>
                <label className="flex items-center gap-3">
                  {!done && !expired && <input type="radio" name="optionId" value={o.id} defaultChecked={q.options.length === 1} className="h-4 w-4" />}
                  <h2 className="font-semibold text-lg text-slate-900">{o.name}</h2>
                  <span className="ml-auto text-lg font-semibold tabular-nums">{usd(total, 2)}</span>
                </label>
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {o.lineItems.map((l) => (
                    <li key={l.id} className="py-2 flex gap-3">
                      {l.isOptional && !done && !expired && <input type="checkbox" name="addOn" value={l.id} className="mt-1" />}
                      <div className="flex-1"><p className="font-medium">{l.name}{l.isOptional && <span className="ml-2 text-xs text-violet-700">optional add-on</span>}</p>
                        {l.description && <p className="text-slate-500">{l.description}</p>}
                        <p className="text-slate-500">{Number(l.quantity)}{UNIT[l.unit]} × {usd(l.unitPrice, 2)}</p></div>
                      <span className="tabular-nums">{usd(Number(l.quantity) * Number(l.unitPrice), 2)}</span>
                    </li>
                  ))}
                </ul>
                {discount > 0 && <p className="text-sm text-slate-600 text-right mt-2">Includes discount of {usd(discount, 2)}</p>}
              </section>
            );
          })}
          {!done && !expired && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <label className="block text-sm font-medium">Your full name<input name="name" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <button name="intent" value="approve" className="w-full sm:w-auto rounded-md bg-violet-700 text-white px-6 py-2.5 font-medium">Approve selected option</button>
              <details className="text-sm">
                <summary className="cursor-pointer text-violet-700">Request changes instead</summary>
                <textarea name="message" rows={3} placeholder="What would you like changed?" className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2" />
                <button name="intent" value="changes" className="mt-2 rounded-md border border-slate-300 px-4 py-2">Send request</button>
              </details>
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
