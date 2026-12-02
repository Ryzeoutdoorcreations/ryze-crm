import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { usd } from "@/lib/format";
import { getSession } from "@/lib/auth";
import { getSetting } from "@/lib/settings";
import { CO_OPEN, UNIT, canEditChangeOrders, signChangeOrder } from "@/lib/change-orders";
import { SignForm } from "../../c/[token]/sign-form";

/*
 * Public change order page (David, 2026-12-02). No login; the unguessable token is the key. The customer reads what's
 * being added and signs, on the rep's iPad (?present=1 with the rep signed in) or on their own phone. Like the proposal,
 * the customer sees each item's quantity, not line prices, and the change order's total.
 */

async function sign(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const present = formData.get("present") ? "present=1&" : "";
  const h = await headers();
  try {
    await signChangeOrder(token, { name: String(formData.get("name") ?? ""), signature: String(formData.get("signature") ?? ""),
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, agent: h.get("user-agent") });
  } catch {
    redirect(`/co/${token}?${present}error=1`);
  }
  redirect(`/co/${token}${present ? "?present=1" : ""}`);
}

export default async function PublicChangeOrder({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ present?: string; error?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const co = await db.changeOrder.findUnique({ where: { publicToken: token }, include: {
    customer: { select: { displayName: true, firstName: true } }, lines: { orderBy: { order: "asc" }, include: { product: { select: { imageMime: true } } } },
    job: { select: { number: true, title: true, property: { select: { street1: true, city: true } },
      quote: { select: { contract: { select: { number: true, total: true, status: true } } } } } } } });
  if (!co || co.status === "draft") notFound();
  const session = sp.present ? await getSession() : null;
  const rep = !!session && canEditChangeOrders(session.perms);
  if (!co.viewedAt && !rep && CO_OPEN.includes(co.status)) {
    await db.changeOrder.update({ where: { id: co.id }, data: { viewedAt: new Date(), status: co.status === "sent" ? "viewed" : co.status } });
    await db.activity.create({ data: { type: "change_order_viewed", body: `Customer opened change order #${co.number}`, customerId: co.customerId, jobId: co.jobId } });
  }
  const open = CO_OPEN.includes(co.status), signed = co.status === "approved";
  const contract = co.job?.quote?.contract?.status === "signed" ? co.job.quote.contract : null;
  // Earlier signed change orders on the same job, so the customer sees the new project total.
  const earlier = co.jobId ? await db.changeOrder.findMany({ where: { jobId: co.jobId, status: "approved", id: { not: co.id }, number: { lt: co.number } }, select: { number: true, total: true } }) : [];
  const total = Number(co.total), subtotal = Number(co.subtotal), discount = Number(co.discount);
  const before = contract ? Number(contract.total) + earlier.reduce((s, e) => s + Number(e.total), 0) : null;
  const [coAddress, coPhone, coRoc] = await Promise.all([getSetting("company.address"), getSetting("company.phone"), getSetting("company.roc")]);
  const company = ["Ryze Outdoor Creations", coAddress, coPhone, coRoc && `ROC #${coRoc.replace(/^#/, "")}`].filter(Boolean).join(" · ");
  const first = co.customer.firstName || co.customer.displayName.split(/\s+/)[0];
  const card = "rounded-2xl border border-slate-200 bg-white p-5";
  const p = co.job?.property;

  return (
    <main id="top" className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="h-10 w-10 shrink-0 rounded-lg bg-black object-contain" />
            <div className="min-w-0"><p className="font-semibold text-slate-900">Change order #{co.number}: {co.title}</p>
              <p className="text-xs text-slate-500">{co.customer.displayName}{p?.street1 && ` · ${p.street1}`}{contract ? ` · Contract #${contract.number}` : ""}</p>
              <p className="text-xs text-slate-500">{company}</p></div>
          </div>
          {rep && <a href={`/change-orders/${co.id}`} className="shrink-0 text-xs text-slate-500 underline">Back to CRM</a>}
        </div>

        {co.status === "void" && <div className="rounded-lg border border-slate-200 bg-slate-100 p-4">This change order is no longer active. Please contact us.</div>}
        {co.status === "declined" && <div className="rounded-lg border border-slate-200 bg-slate-100 p-4">This change order was declined. Please contact us if you&apos;d like to go ahead.</div>}
        {sp.error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">Please type your name, sign in the box and tick the agreement to sign.</div>}
        {signed && (
          <div className="rounded-2xl border border-green-200 bg-green-50 p-5 text-green-900">
            <p className="text-lg font-semibold">Thank you, {first}! ✅</p>
            <p className="mt-1">Change order #{co.number} is signed{co.approvedAt ? ` (${co.approvedAt.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "long", day: "numeric", year: "numeric" })})` : ""}. We&apos;ve added it to your project, and your crew will see it on their work order.</p>
          </div>
        )}

        <section className={card}>
          <h1 className="text-xl font-bold text-slate-900">{open ? `${first}, here's the change to your project` : "What's being added"}</h1>
          {co.notes && <p className="mt-2 whitespace-pre-wrap text-slate-700">{co.notes}</p>}
          <ul className="mt-4 divide-y divide-slate-100 border-y border-slate-100">
            {co.lines.map((l) => (
              <li key={l.id} className="flex gap-3 py-3">
                {l.productId && l.product?.imageMime ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/co/${token}/product/${l.productId}`} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover" />
                ) : <span className="h-14 w-14 shrink-0 rounded-lg bg-slate-100" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">{l.name}</p>
                  {l.description && <p className="whitespace-pre-wrap text-sm text-slate-500">{l.description}</p>}
                </div>
                <span className="shrink-0 text-sm font-medium tabular-nums text-slate-700">{Number(l.quantity).toLocaleString()} {UNIT[l.unit]}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 space-y-1.5 text-sm">
            {discount > 0 && <>
              <div className="flex justify-between text-slate-600"><span>Items</span><span className="tabular-nums">{usd(subtotal, 2)}</span></div>
              <div className="flex justify-between text-green-700"><span>Savings</span><span className="tabular-nums">−{usd(discount, 2)}</span></div>
            </>}
            <div className="flex justify-between text-lg font-bold text-slate-900"><span>This change order</span><span className="tabular-nums">{usd(total, 2)}</span></div>
            {before !== null && <>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-slate-600"><span>Your project{earlier.length ? " (with earlier changes)" : ""}</span><span className="tabular-nums">{usd(before, 2)}</span></div>
              <div className="flex justify-between font-semibold text-slate-900"><span>New project total</span><span className="tabular-nums">{usd(before + total, 2)}</span></div>
            </>}
            <p className="pt-2 text-xs text-slate-500">This amount is added to your project invoice and is due with your remaining balance. All other terms of your original contract stay the same.</p>
          </div>
        </section>

        {open && <SignForm action={sign} token={token} present={rep} button="Sign change order"
          agreement="I approve this change to my project and its price. All other terms of my contract stay the same. I understand my typed name and drawn signature are my electronic signature." />}

        {signed && co.signature && (
          <section className={`${card} text-sm`}>
            <p className="text-slate-500">Signed by</p>
            <p className="font-medium text-slate-900">{co.signerName}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={co.signature} alt={`Signature of ${co.signerName}`} className="mt-2 h-20 w-auto" />
          </section>
        )}
      </div>
    </main>
  );
}
