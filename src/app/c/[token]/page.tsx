import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { date, usd } from "@/lib/format";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { recordDeposit, requestDepositWaiver, signContract } from "@/lib/contracts";
import { goodleapReady, paymentOptions, sendApplication } from "@/lib/goodleap";
import { ContractBody } from "@/components/contract-body";
import { NextSteps } from "@/components/next-steps";
import { SignForm } from "./sign-form";

// Public signing page for a contract. No login; the unguessable token is the key.
// ?present=1 is the rep's in-home close: payment choice, signature, then deposit or GoodLeap, on the same screen.

const qs = (present: boolean, extra = "") => (present ? `?present=1${extra}` : extra ? `?${extra.slice(1)}` : "");

async function sign(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const present = !!formData.get("present");
  const h = await headers();
  try {
    await signContract(token, { name: String(formData.get("name") ?? ""), signature: String(formData.get("signature") ?? ""),
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, agent: h.get("user-agent") });
  } catch {
    redirect(`/c/${token}${qs(present, "&error=1")}`);
  }
  redirect(`/c/${token}${qs(present)}`);
}

/** Rep only: how the customer is paying (deposit now, or GoodLeap financing). */
async function setPayment(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const s = await getSession();
  const c = await db.contract.findUnique({ where: { publicToken: token } });
  if (s && c && can(s.perms, "contracts", "edit") && ["sent", "viewed"].includes(c.status))
    await db.contract.update({ where: { id: c.id }, data: { paymentMethod: formData.get("method") === "financing" ? "financing" : "cash" } });
  redirect(`/c/${token}?present=1`);
}

/** Rep only: the deposit taken in the home (card terminal, check, cash). Closes the deal and starts the project. */
async function collectDeposit(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const s = await getSession();
  const c = await db.contract.findUnique({ where: { publicToken: token } });
  if (!s || !c || !can(s.perms, "financials", "create")) redirect(`/c/${token}?present=1&payerror=${encodeURIComponent("Your role can't record payments. Ask the office to record the deposit.")}`);
  try {
    await recordDeposit(c!.id, { amount: Number(String(formData.get("amount") ?? "").replace(/[$,]/g, "")), method: String(formData.get("method") || "card"),
      reference: String(formData.get("reference") ?? "").trim() || null, receivedAt: new Date() }, s!.user.id);
  } catch (e) {
    redirect(`/c/${token}?present=1&payerror=${encodeURIComponent((e as Error).message)}`);
  }
  redirect(`/c/${token}?present=1${c!.paymentMethod === "financing" ? "" : "&welcome=1"}`);
}

/** Rep only: no deposit today. A manager has to approve before the deal moves on. */
async function askNoDeposit(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const s = await getSession();
  const c = await db.contract.findUnique({ where: { publicToken: token } });
  if (!s || !c || !can(s.perms, "contracts", "edit")) redirect(`/c/${token}?present=1`);
  try { await requestDepositWaiver(c!.id, String(formData.get("reason") ?? ""), s!.user.id); }
  catch (e) { redirect(`/c/${token}?present=1&payerror=${encodeURIComponent((e as Error).message)}`); }
  redirect(`/c/${token}?present=1`);
}

/** Rep only: emails the customer GoodLeap's secure application for the contract amount. */
async function startFinancing(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const s = await getSession();
  const c = await db.contract.findUnique({ where: { publicToken: token } });
  if (!s || !c || !can(s.perms, "quotes", "edit")) redirect(`/c/${token}?present=1`);
  let msg = "";
  try {
    await sendApplication({ quoteId: c!.quoteId, offerId: String(formData.get("offerId") ?? ""), email: String(formData.get("email") ?? "") }, s!.user.id);
    msg = "sent";
  } catch (e) { msg = (e as Error).message; }
  redirect(`/c/${token}?present=1&${msg === "sent" ? "welcome=1&financing=1" : `payerror=${encodeURIComponent(msg)}`}`);
}

export default async function PublicContract({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; present?: string; payerror?: string; welcome?: string; financing?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const c = await db.contract.findUnique({ where: { publicToken: token }, include: { customer: true, invoices: { where: { kind: "deposit" }, select: { id: true } }, quote: { include: { property: true } } } });
  if (!c || c.status === "draft") notFound();
  const session = sp.present ? await getSession() : null;
  const rep = !!session && can(session.perms, "contracts", "edit");
  if (!c.viewedAt && !rep) {
    await db.contract.update({ where: { id: c.id }, data: { viewedAt: new Date(), status: c.status === "sent" ? "viewed" : c.status } });
    await db.activity.create({ data: { type: "contract_viewed", body: `Customer opened contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId } });
  }
  const p = c.quote.property;
  const open = ["sent", "viewed"].includes(c.status);
  const signed = c.status === "signed";
  const deposited = c.invoices.length > 0;
  const financing = c.paymentMethod === "financing";
  const total = Number(c.total), deposit = Number(c.depositAmount);
  const timeline = rep && (sp.welcome || deposited) ? await getSetting("proposal.timeline") : "";
  const offers = rep && signed && financing && (deposited || c.depositWaiver) && !sp.welcome && goodleapReady() ? (await paymentOptions(total).catch(() => null))?.options ?? [] : [];
  const first = c.customer.firstName || c.customer.displayName.split(/\s+/)[0];
  const card = "rounded-2xl border border-slate-200 bg-white p-5";

  const depositHandled = deposited || c.depositWaiver === "approved" || c.depositWaiver === "pending";
  if (rep && (sp.welcome || (signed && deposited && !financing))) {
    return (
      <main style={{ ["--brand" as string]: "#6d28d9" }} className="min-h-screen bg-[#ecebe7] px-4 py-8">
        <div className="mx-auto max-w-4xl space-y-6">
          <a href={`/contracts/${c.id}`} className="text-xs text-slate-500 underline">← Back to CRM</a>
          <section className="overflow-hidden rounded-[2rem] bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_80%,#22d3ee)] p-8 text-center text-white sm:p-12">
            <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-28 w-28 rounded-2xl bg-black object-contain ring-4 ring-white/80" />
            <h1 className="mt-6 text-3xl font-bold sm:text-4xl">Welcome to the Ryze family, {first}! 🎉</h1>
            <p className="mt-3 text-lg text-white/90">{sp.financing ? "Your GoodLeap application is on its way to your email. Once it's approved, we'll get you on the schedule."
              : `Your project is booked. Contract #${c.number} is signed${deposited ? " and your deposit is in" : ""}.${financing ? " Next, we'll finish your GoodLeap financing with you." : ""}`}</p>
          </section>
          <NextSteps text={timeline} heading="Here's what happens next" done={1} />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {rep && <a href={`/contracts/${c.id}`} className="text-xs text-slate-500 underline">← Back to CRM</a>}
        <header>
          <p className="text-xs font-semibold tracking-widest text-violet-700 uppercase">Ryze Outdoor Creations</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Contract #{c.number}: {c.title}</h1>
          <p className="text-sm text-slate-600 mt-1">For {c.customer.displayName}{p?.street1 && ` · ${p.street1}, ${p.city ?? ""}`} · {date(c.sentAt ?? c.createdAt)}</p>
        </header>
        {rep && open && <p className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">Proposal approved ✓ Last step: review the contract together and sign below.</p>}
        {signed && !rep && <div className="rounded-lg bg-green-50 border border-green-200 p-4 text-green-900">Thank you, {c.signerName}! You signed this contract on {date(c.signedAt)}. We&apos;ll be in touch about your deposit and schedule.</div>}
        {c.status === "void" && <div className="rounded-lg bg-slate-100 border border-slate-200 p-4">This contract is no longer active. Please contact us.</div>}
        {sp.error && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">Please type your name, sign in the box and tick the agreement to sign.</div>}
        {sp.payerror && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">{sp.payerror}</div>}

        {rep && open && (
          <form action={setPayment} className={`${card} space-y-3`}>
            <input type="hidden" name="token" value={token} />
            <p className="font-semibold text-slate-900">How would you like to pay?</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["cash", "Pay a deposit today", `${usd(deposit, 2)} today by card, check or cash. The balance is due as set out in the contract.`],
                ["financing", "Finance with GoodLeap", "Low monthly payments. We'll send a secure application to your email right after you sign."]] as const).map(([v, t, d]) => (
                <button key={v} name="method" value={v} className={`rounded-xl border-2 p-4 text-left ${c.paymentMethod === v ? "border-violet-700 bg-violet-50" : "border-slate-200 hover:border-slate-300"}`}>
                  <span className="block font-medium text-slate-900">{c.paymentMethod === v ? "✓ " : ""}{t}</span><span className="mt-1 block text-sm text-slate-600">{d}</span>
                </button>))}
            </div>
          </form>
        )}

        <article className="bg-white rounded-xl border border-slate-200 p-5"><ContractBody c={c} /></article>
        {open && <SignForm action={sign} token={token} present={rep} />}

        {rep && signed && !depositHandled && (<>
          <form action={collectDeposit} className={`${card} space-y-3`}>
            <input type="hidden" name="token" value={token} />
            <p className="text-lg font-semibold text-slate-900">Signed ✓ Collect the deposit</p>
            <p className="text-sm text-slate-600">{financing ? "Financed projects still put the deposit down today; GoodLeap covers the rest. " : ""}Take the payment on your card reader (or collect the check), then record it here. This closes the deal and starts the project in production.</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">Amount<input name="amount" defaultValue={deposit.toFixed(2)} inputMode="decimal" className="mt-1 block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
              <label className="text-sm">Paid by<select name="method" className="mt-1 block rounded-md border border-slate-300 px-3 py-2"><option value="card">Card</option><option value="check">Check</option><option value="cash">Cash</option><option value="ach">Bank transfer</option></select></label>
              <label className="text-sm">Check # or receipt #<input name="reference" className="mt-1 block w-40 rounded-md border border-slate-300 px-3 py-2" /></label>
              <button className="rounded-md bg-violet-700 px-5 py-2.5 font-medium text-white">Record deposit</button>
            </div>
          </form>
          <details className={`${card} text-sm`}>
            <summary className="cursor-pointer text-slate-600">No deposit today? Ask a manager</summary>
            <form action={askNoDeposit} className="mt-3 flex flex-wrap items-end gap-3">
              <input type="hidden" name="token" value={token} />
              <label className="flex-1 text-sm">Why no deposit?<input name="reason" required placeholder="e.g. Customer pays by check on Monday" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
              <button className="rounded-md border border-slate-300 px-4 py-2.5 font-medium">Send for approval</button>
            </form>
            <p className="mt-2 text-xs text-slate-500">The deal stays at its current stage until a manager approves.</p>
          </details>
        </>)}
        {rep && signed && c.depositWaiver === "pending" && !deposited && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Waiting for a manager to approve going ahead without a deposit.</p>}
        {rep && signed && financing && depositHandled && (
          <div className={`${card} space-y-3`}>
            <p className="text-lg font-semibold text-slate-900">{deposited ? "Deposit in ✓ " : ""}Start GoodLeap financing</p>
            <p className="text-sm text-slate-600">GoodLeap finances {usd(total - (c.depositWaiver === "approved" ? 0 : deposit), 2)}{c.depositWaiver ? "" : ` (the total less the ${usd(deposit, 2)} deposit)`}.</p>
            {offers.length ? (
              <form action={startFinancing} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="token" value={token} />
                <label className="text-sm">Loan program<select name="offerId" className="mt-1 block rounded-md border border-slate-300 px-3 py-2">
                  {offers.map((o) => <option key={o.offerId} value={o.offerId}>{o.name}{o.monthly ? ` ($${o.monthly.toFixed(2)}/mo)` : ""}</option>)}</select></label>
                <label className="text-sm">Customer email<input name="email" type="email" required defaultValue={c.customer.email ?? ""} className="mt-1 block w-64 rounded-md border border-slate-300 px-3 py-2" /></label>
                <button className="rounded-md bg-violet-700 px-5 py-2.5 font-medium text-white">Email application</button>
              </form>
            ) : <p className="text-sm text-slate-600">GoodLeap isn&apos;t connected yet, so send the application from GoodLeap as usual. The deal is waiting on financing in the pipeline.</p>}
            <a href={`/c/${token}?present=1&welcome=1`} className="inline-block text-sm text-violet-700 underline">Finish</a>
          </div>
        )}
      </div>
    </main>
  );
}
