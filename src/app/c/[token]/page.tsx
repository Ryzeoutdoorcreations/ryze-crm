import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { date, usd } from "@/lib/format";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { contractReadiness, markFinancingApproved, recordDeposit, requestDepositWaiver, scheduleInstall, signContract } from "@/lib/contracts";
import { goodleapReady, paymentOptions, refreshLoan, sendApplication } from "@/lib/goodleap";
import { ContractBody } from "@/components/contract-body";
import { NextSteps } from "@/components/next-steps";
import { SignForm } from "./sign-form";

/*
 * Public contract page. No login; the unguessable token is the key. The same steps run whether the customer
 * is on the rep's iPad (?present=1 with the rep signed in) or on their own phone:
 *   1. pick how to pay and sign        2. deposit invoice (and GoodLeap financing invoice) created
 *   3. deposit in + financing approved  4. rep picks the install date → project in production (Scheduled By Rep)
 *   5. welcome page
 * The rep gets the forms for each step; the customer sees where things stand and can start their GoodLeap application.
 */

const back = (token: string, present: boolean, extra = "", hash = "#steps") => redirect(`/c/${token}${present ? `?present=1${extra ? `&${extra}` : ""}` : extra ? `?${extra}` : ""}${hash}`);
const err = (m: string) => `payerror=${encodeURIComponent(m)}`;

/** The contract for a form post, and whether a signed-in rep is driving it. */
async function load(formData: FormData) {
  const token = String(formData.get("token"));
  const present = !!formData.get("present");
  const c = await db.contract.findUnique({ where: { publicToken: token } });
  const s = present ? await getSession() : null;
  return { token, present, c, s, rep: !!s && can(s.perms, "contracts", "edit") };
}

async function sign(formData: FormData) {
  "use server";
  const { token, present } = await load(formData);
  const h = await headers();
  try {
    await signContract(token, { name: String(formData.get("name") ?? ""), signature: String(formData.get("signature") ?? ""),
      ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null, agent: h.get("user-agent") });
  } catch {
    back(token, present, "error=1", "#sign");
  }
  back(token, present);
}

/** Before signing: deposit only, or GoodLeap financing. The customer or the rep can choose. */
async function setPayment(formData: FormData) {
  "use server";
  const { token, present, c } = await load(formData);
  if (c && ["sent", "viewed"].includes(c.status))
    await db.contract.update({ where: { id: c.id }, data: { paymentMethod: formData.get("method") === "financing" ? "financing" : "cash" } });
  back(token, present, "", "#pay");
}

/** Rep only: the deposit taken in the home (card reader, check, cash). */
async function collectDeposit(formData: FormData) {
  "use server";
  const { token, present, c, s } = await load(formData);
  if (!s || !c || !can(s.perms, "financials", "create")) return back(token, present, err("Your role can't record payments. Ask the office to record the deposit."));
  try {
    await recordDeposit(c.id, { amount: Number(String(formData.get("amount") ?? "").replace(/[$,]/g, "")), method: String(formData.get("method") || "card"),
      reference: String(formData.get("reference") ?? "").trim() || null, receivedAt: new Date() }, s.user.id);
  } catch (e) { back(token, present, err((e as Error).message)); }
  back(token, present);
}

/** Rep only: no deposit today. A manager has to approve before the deal moves on. */
async function askNoDeposit(formData: FormData) {
  "use server";
  const { token, present, c, s, rep } = await load(formData);
  if (!rep || !c) return back(token, present);
  try { await requestDepositWaiver(c.id, String(formData.get("reason") ?? ""), s!.user.id); }
  catch (e) { back(token, present, err((e as Error).message)); }
  back(token, present);
}

/** GoodLeap's secure application, emailed to the customer. The rep or the customer can send it. */
async function startFinancing(formData: FormData) {
  "use server";
  const { token, present, c, s, rep } = await load(formData);
  if (!c || c.status !== "signed" || c.paymentMethod !== "financing") return back(token, present);
  let msg = "sent=1";
  try { await sendApplication({ quoteId: c.quoteId, offerId: String(formData.get("offerId") ?? ""), email: String(formData.get("email") ?? "") }, rep ? s!.user.id : null); }
  catch (e) { msg = err((e as Error).message); }
  back(token, present, msg);
}

/** Rep only: re-check GoodLeap, or record that GoodLeap approved the loan (seen in the GoodLeap portal). */
async function financingStatus(formData: FormData) {
  "use server";
  const { token, present, c, s, rep } = await load(formData);
  if (!rep || !c) return back(token, present);
  try {
    if (formData.get("approved")) await markFinancingApproved(c.id, s!.user.id);
    else for (const l of await db.financingLoan.findMany({ where: { quoteId: c.quoteId }, select: { id: true } })) await refreshLoan(l.id);
  } catch (e) { back(token, present, err((e as Error).message)); }
  back(token, present);
}

/** Rep only: the install date picked with the customer. Wins the deal and puts the project in production. */
async function pickInstallDate(formData: FormData) {
  "use server";
  const { token, present, c, s, rep } = await load(formData);
  if (!rep || !c) return back(token, present);
  try { await scheduleInstall(c.id, String(formData.get("day") ?? ""), s!.user.id); }
  catch (e) { back(token, present, err((e as Error).message)); }
  back(token, present);
}

const longDay = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "long", month: "long", day: "numeric", year: "numeric" });

export default async function PublicContract({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; present?: string; payerror?: string; sent?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const c = await db.contract.findUnique({ where: { publicToken: token }, include: { customer: true,
    invoices: { where: { status: { not: "void" } }, orderBy: { createdAt: "asc" } }, quote: { include: { property: true } } } });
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
  const financing = c.paymentMethod === "financing";
  const total = Number(c.total), deposit = Number(c.depositAmount);
  const r = signed ? await contractReadiness(c.id) : null;
  const first = c.customer.firstName || c.customer.displayName.split(/\s+/)[0];
  const card = "rounded-2xl border border-slate-200 bg-white p-5";
  const presentField = rep ? <input type="hidden" name="present" value="1" /> : null;
  const hidden = <><input type="hidden" name="token" value={token} />{presentField}</>;

  // 5. Welcome: the install date is set and the project is in production.
  if (r?.scheduled && c.installAt) {
    const timeline = await getSetting("proposal.timeline");
    return (
      <main style={{ ["--brand" as string]: "#6d28d9" }} className="min-h-screen bg-[#ecebe7] px-4 py-8">
        <div className="mx-auto max-w-4xl space-y-6">
          {rep && <a href={`/contracts/${c.id}`} className="text-xs text-slate-500 underline">← Back to CRM</a>}
          <section className="overflow-hidden rounded-[2rem] bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_80%,#22d3ee)] p-8 text-center text-white sm:p-12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-28 w-28 rounded-2xl bg-black object-contain ring-4 ring-white/80" />
            <h1 className="mt-6 text-3xl font-bold sm:text-4xl">Welcome to the Ryze family, {first}! 🎉</h1>
            <p className="mt-3 text-lg text-white/90">Your project is booked. Contract #{c.number} is signed{r.depositPaid > 0 ? ", your deposit is in" : ""}{financing ? " and your GoodLeap financing is approved" : ""}.</p>
            <p className="mx-auto mt-6 inline-block rounded-2xl bg-white/15 px-6 py-4 text-left ring-1 ring-white/30">
              <span className="block text-xs font-semibold uppercase tracking-widest text-white/70">Install day</span>
              <span className="block text-2xl font-bold">{longDay(c.installAt)}</span>
            </p>
          </section>
          <NextSteps text={timeline} heading="Here's what happens next" done={1} />
          {rep && <p className="text-center text-sm text-slate-500">Need a different day? <a href={`/contracts/${c.id}`} className="underline">Move the install date in the CRM</a>.</p>}
        </div>
      </main>
    );
  }

  const depInv = c.invoices.find((i) => i.kind === "deposit");
  const finInv = c.invoices.find((i) => i.kind === "financing");
  const loan = signed && financing ? await db.financingLoan.findFirst({ where: { quoteId: c.quoteId }, orderBy: { createdAt: "desc" } }) : null;
  const offers = signed && financing && !r?.financingOk && (!loan || rep) && goodleapReady() ? (await paymentOptions(Math.max(total - deposit, 0)).catch(() => null))?.options ?? [] : [];
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const steps = r ? [
    { t: "Signed", ok: true },
    { t: "Deposit", ok: r.depositOk },
    ...(financing ? [{ t: "GoodLeap financing", ok: r.financingOk }] : []),
    { t: "Install date", ok: r.scheduled },
  ] : [];
  const pretty = (s: string | null) => (s ?? "").toLowerCase().replace(/_/g, " ");

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {rep && <a href={`/contracts/${c.id}`} className="text-xs text-slate-500 underline">← Back to CRM</a>}
        <header>
          <p className="text-xs font-semibold tracking-widest text-violet-700 uppercase">Ryze Outdoor Creations</p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">Contract #{c.number}: {c.title}</h1>
          <p className="text-sm text-slate-600 mt-1">For {c.customer.displayName}{p?.street1 && ` · ${p.street1}, ${p.city ?? ""}`} · {date(c.sentAt ?? c.createdAt)}</p>
        </header>
        {open && <p className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">{rep ? "Proposal approved ✓ Last step: pick how to pay, review the contract together and sign below." : "Pick how you'd like to pay, review the contract and sign below."}</p>}
        {c.status === "void" && <div className="rounded-lg bg-slate-100 border border-slate-200 p-4">This contract is no longer active. Please contact us.</div>}
        {sp.error && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">Please type your name, sign in the box and tick the agreement to sign.</div>}
        {sp.payerror && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">{sp.payerror}</div>}

        {/* Steps 2 to 4, for the rep and the customer alike */}
        {r && (
          <section id="steps" className={`${card} scroll-mt-4 space-y-4`}>
            <div>
              <p className="text-lg font-semibold text-slate-900">{rep ? "Signed ✓ Next steps" : `Thank you, ${c.signerName}! Here's where your project stands.`}</p>
              <p className="text-sm text-slate-600">Signed {date(c.signedAt)}. Once the deposit is in{financing ? " and GoodLeap approves your financing" : ""}, {rep ? "pick the install date together." : "we'll set your install date with you."}</p>
            </div>
            <ol className={`grid grid-cols-2 gap-2 text-sm ${steps.length === 4 ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
              {steps.map((s, i) => <li key={s.t} className={`rounded-lg border px-3 py-2 ${s.ok ? "border-green-200 bg-green-50 text-green-800" : "border-slate-200 text-slate-600"}`}>
                <span className="text-xs text-slate-500">Step {i + 1}</span><span className="block font-medium">{s.ok ? "✓ " : ""}{s.t}</span></li>)}
            </ol>

            {/* Deposit */}
            {!r.depositOk && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <p className="font-semibold text-slate-900">Deposit: {usd(deposit - r.depositPaid, 2)} due{depInv ? ` (invoice #${depInv.number})` : ""}</p>
                {c.depositWaiver === "pending" ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{rep ? "Waiting for a manager to approve going ahead without a deposit." : "Our office is reviewing your deposit. We'll be in touch."}</p>
                ) : rep ? (<>
                  <p className="text-sm text-slate-600">{financing ? "Financed projects still put the deposit down today; GoodLeap covers the rest. " : ""}Take the payment on your card reader (or collect the check), then record it here.</p>
                  <form action={collectDeposit} className="flex flex-wrap items-end gap-3">
                    {hidden}
                    <label className="text-sm">Amount<input name="amount" defaultValue={Math.max(deposit - r.depositPaid, 0).toFixed(2)} inputMode="decimal" className="mt-1 block w-32 rounded-md border border-slate-300 px-3 py-2" /></label>
                    <label className="text-sm">Paid by<select name="method" className="mt-1 block rounded-md border border-slate-300 px-3 py-2"><option value="card">Card</option><option value="check">Check</option><option value="cash">Cash</option><option value="ach">Bank transfer</option></select></label>
                    <label className="text-sm">Check # or receipt #<input name="reference" className="mt-1 block w-40 rounded-md border border-slate-300 px-3 py-2" /></label>
                    <button className="rounded-md bg-violet-700 px-5 py-2.5 font-medium text-white">Record deposit</button>
                  </form>
                  <details className="text-sm">
                    <summary className="cursor-pointer text-slate-600">No deposit today? Ask a manager</summary>
                    <form action={askNoDeposit} className="mt-3 flex flex-wrap items-end gap-3">
                      {hidden}
                      <label className="flex-1 text-sm">Why no deposit?<input name="reason" required placeholder="e.g. Customer pays by check on Monday" className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2" /></label>
                      <button className="rounded-md border border-slate-300 px-4 py-2.5 font-medium">Send for approval</button>
                    </form>
                    <p className="mt-2 text-xs text-slate-500">The deal stays at its current stage until a manager approves.</p>
                  </details>
                </>) : <p className="text-sm text-slate-600">Your project consultant will collect the {usd(deposit, 2)} deposit by card, check or bank transfer. Questions? Just reply to the message we sent you.</p>}
              </div>
            )}
            {r.depositOk && <p className="border-t border-slate-100 pt-4 text-sm text-green-800">✓ {r.depositPaid > 0 ? `Deposit of ${usd(r.depositPaid, 2)} received.` : "No deposit needed (approved by a manager)."}</p>}

            {/* GoodLeap financing */}
            {financing && !r.financingOk && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <p className="font-semibold text-slate-900">GoodLeap financing: {usd(Number(finInv?.total ?? total - deposit), 2)}</p>
                {loan ? (
                  <p className="text-sm text-slate-600">{loan.goodleapLoanId ? `Application received by GoodLeap (${pretty(loan.status)}).` : `Application emailed to ${loan.shareEmail}.`}{" "}
                    {rep ? "Once GoodLeap approves it, this moves on by itself, or mark it approved below." : "Check your email to finish it. We'll move ahead as soon as GoodLeap approves it."}
                    {!rep && loan.shareLink && !loan.goodleapLoanId && <> <a href={loan.shareLink} className="font-medium text-violet-700 underline">Open your application</a></>}</p>
                ) : <p className="text-sm text-slate-600">{rep ? "Send GoodLeap's secure application to the customer's email. They apply on their phone; the CRM never sees their SSN or income." : "Apply with GoodLeap: we'll email you their secure application. It takes a few minutes on your phone."}</p>}
                {sp.sent && <p className="text-sm text-green-800">Application sent. Check the email inbox for a message from GoodLeap.</p>}
                {offers.length > 0 && (
                  <form action={startFinancing} className="flex flex-wrap items-end gap-3">
                    {hidden}
                    <label className="text-sm">Loan program<select name="offerId" className="mt-1 block rounded-md border border-slate-300 px-3 py-2">
                      {offers.map((o) => <option key={o.offerId} value={o.offerId}>{o.name}{o.monthly ? ` ($${o.monthly.toFixed(2)}/mo)` : ""}</option>)}</select></label>
                    <label className="text-sm">{rep ? "Customer email" : "Your email"}<input name="email" type="email" required defaultValue={loan?.shareEmail ?? c.customer.email ?? ""} className="mt-1 block w-64 rounded-md border border-slate-300 px-3 py-2" /></label>
                    <button className="rounded-md bg-violet-700 px-5 py-2.5 font-medium text-white">{loan ? "Send again" : "Email application"}</button>
                  </form>
                )}
                {!offers.length && !loan && <p className="text-sm text-slate-500">{rep ? "GoodLeap isn't connected yet, so send the application from GoodLeap as usual, then mark it approved here." : "Your project consultant will send your GoodLeap application."}</p>}
                {rep && (
                  <form action={financingStatus} className="flex flex-wrap gap-2">
                    {hidden}
                    {loan && <button className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium">Check GoodLeap now</button>}
                    <button name="approved" value="1" className="rounded-md bg-green-700 px-4 py-2 text-sm font-medium text-white">GoodLeap approved it</button>
                  </form>
                )}
              </div>
            )}
            {financing && r.financingOk && <p className="text-sm text-green-800">✓ GoodLeap financing approved.</p>}

            {/* Install date */}
            <div className="space-y-3 border-t border-slate-100 pt-4">
              <p className="font-semibold text-slate-900">Install date</p>
              {!r.ready ? <p className="text-sm text-slate-500">{rep ? "Opens once the steps above are done." : "We'll set this with you once the steps above are done."}</p>
                : rep ? (
                  <form action={pickInstallDate} className="flex flex-wrap items-end gap-3">
                    {hidden}
                    <label className="text-sm">Install day<input type="date" name="day" required min={today} className="mt-1 block rounded-md border border-slate-300 px-3 py-2" /></label>
                    <button className="rounded-md bg-violet-700 px-5 py-2.5 font-medium text-white">Book install</button>
                    <span className="w-full text-xs text-slate-500">This moves the deal to Closed Won and puts the project in production as Scheduled By Rep, with the install on the calendar.</span>
                  </form>
                ) : <p className="text-sm text-slate-600">You&apos;re all set to schedule. Your project consultant will reach out to pick your install date.</p>}
            </div>
          </section>
        )}

        {/* 1. Payment choice, then the contract and signature */}
        {open && (
          <form id="pay" action={setPayment} className={`${card} scroll-mt-4 space-y-3`}>
            {hidden}
            <p className="font-semibold text-slate-900">How would you like to pay?</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["cash", "Pay with a deposit", `${usd(deposit, 2)} deposit, then the balance as set out in the contract.`],
                ["financing", "Finance with GoodLeap", `${usd(deposit, 2)} deposit, and GoodLeap finances the other ${usd(total - deposit, 2)} with low monthly payments.`]] as const).map(([v, t, d]) => (
                <button key={v} name="method" value={v} className={`rounded-xl border-2 p-4 text-left ${c.paymentMethod === v ? "border-violet-700 bg-violet-50" : "border-slate-200 hover:border-slate-300"}`}>
                  <span className="block font-medium text-slate-900">{c.paymentMethod === v ? "✓ " : ""}{t}</span><span className="mt-1 block text-sm text-slate-600">{d}</span>
                </button>))}
            </div>
          </form>
        )}

        <article className="bg-white rounded-xl border border-slate-200 p-5"><ContractBody c={c} /></article>
        {open && <div id="sign"><SignForm action={sign} token={token} present={rep} /></div>}
      </div>
    </main>
  );
}
