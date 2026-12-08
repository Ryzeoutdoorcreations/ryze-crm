import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { usd } from "@/lib/format";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { contractReadiness, lenderName, markFinancingApproved, markFinancingDeclined, otherLenders, recordDeposit, requestDepositWaiver, scheduleInstall, signContract, canChoosePayment, choosePaymentMethod, depositPercentFor } from "@/lib/contracts";
import { goodleapReady, paymentOptions, refreshLoan, sendApplication } from "@/lib/goodleap";
import { ContractBody } from "@/components/contract-body";
import { InstallPhotos } from "@/components/photos/install-photos";
import { installPhotoGate } from "@/lib/photos";
import { NextSteps } from "@/components/next-steps";
import { SignForm } from "./sign-form";
import { confirmReturn, payableNow, stripeSite } from "@/lib/stripe";
import { justPaidOnline } from "@/lib/patriot";
import { onlinePayReady, onlineProvider } from "@/lib/online-pay";
import { PayOnline } from "@/components/pay-online";

/*
 * Public contract page. No login; the unguessable token is the key. The same steps run whether the customer
 * is on the rep's iPad (?present=1 with the rep signed in) or on their own phone:
 *   1. pick how to pay and sign        2. deposit invoice (and GoodLeap financing invoice) created
 *   3. deposit in + financing approved  4. rep picks the install date → project in production (Scheduled By Rep)
 *   5. welcome page
 * The rep gets the forms for each step; the customer sees where things stand and can start their GoodLeap application.
 */

const back = (token: string, present: boolean, extra = "", hash = "#top") => redirect(`/c/${token}${present ? `?present=1${extra ? `&${extra}` : ""}` : extra ? `?${extra}` : ""}${hash}`);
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
    back(token, present, "error=1");
  }
  back(token, present);
}

/** Right after signing: deposit only, or GoodLeap financing. The customer or the rep can choose. */
async function setPayment(formData: FormData) {
  "use server";
  const { token, present, c } = await load(formData);
  if (c) await choosePaymentMethod(c.id, formData.get("method") === "financing" ? "financing" : "cash");
  back(token, present);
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
  let msg = "sent=1", link: string | null = null;
  // "Apply now on this iPad" (rep only): open GoodLeap's application right away; GoodLeap sends them back here after.
  const here = rep && !!formData.get("here");
  try {
    const r = await sendApplication({ quoteId: c.quoteId, offerId: String(formData.get("offerId") ?? ""), email: String(formData.get("email") ?? ""), here,
      returnUrl: `${stripeSite(await headers())}/c/${token}${present ? "?present=1&" : "?"}applied=1#top` }, rep ? s!.user.id : null);
    if (here) link = r.link;
  }
  catch (e) { msg = err((e as Error).message); }
  if (link) redirect(link);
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

/** Rep only: the lender didn't approve. Switch to card/check, or try another lender (Settings > Contracts). */
async function financingDeclined(formData: FormData) {
  "use server";
  const { token, present, c, s, rep } = await load(formData);
  if (!rep || !c) return back(token, present);
  const next = String(formData.get("next") ?? "");
  try { await markFinancingDeclined(c.id, next === "cash" ? { cash: true } : { lender: next }, s!.user.id); }
  catch (e) { back(token, present, err((e as Error).message)); }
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

export default async function PublicContract({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; present?: string; payerror?: string; sent?: string; applied?: string; step?: string; stripe_session?: string; stripe?: string; paid?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  // Back from paying the deposit on Stripe: record it now, so the next step shows straight away.
  let paidOnline: { paid: boolean; processing: boolean; amount: number } | null = sp.stripe_session ? await confirmReturn(sp.stripe_session) : null;
  // Back from our card pay page (?paid=1): thank them for it.
  for (const i of await db.invoice.findMany({ where: { contract: { publicToken: token }, status: { not: "void" } }, select: { id: true } }))
    if (sp.paid) paidOnline ??= await justPaidOnline(i.id);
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
  const [cashPct, finPct] = await Promise.all([depositPercentFor("cash"), depositPercentFor("financing")]);
  const cashDeposit = Math.round(total * cashPct) / 100, finDeposit = Math.round(total * finPct) / 100;
  const r = signed ? await contractReadiness(c.id) : null;
  const gate = rep && r?.ready && !r.scheduled ? await installPhotoGate(c.customerId, c.quoteId) : null;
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
          <section data-tour="installed" className="overflow-hidden rounded-[2rem] bg-[linear-gradient(120deg,#0b0b14,#3b0f7a_45%,#c2187a_80%,#22d3ee)] p-8 text-center text-white sm:p-12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="mx-auto h-28 w-28 rounded-2xl bg-black object-contain ring-4 ring-white/80" />
            <h1 className="mt-6 text-3xl font-bold sm:text-4xl">Welcome to the Ryze family, {first}! 🎉</h1>
            <p className="mt-3 text-lg text-white/90">Your project is booked. Contract #{c.number} is signed{r.depositPaid > 0 ? ", your deposit is in" : ""}{financing ? ` and your ${lenderName(c)} financing is approved` : ""}.</p>
            <p className="mx-auto mt-6 inline-block rounded-2xl bg-white/15 px-6 py-4 text-left ring-1 ring-white/30">
              <span className="block text-xs font-semibold uppercase tracking-widest text-white/70">Install day</span>
              <span className="block text-2xl font-bold">{longDay(c.installAt)}</span>
            </p>
          </section>
          <NextSteps text={timeline} heading="Here's what happens next" done={1} />
          {c.invoices[0]?.publicToken && <p className="text-center"><a href={`/i/${c.invoices[0].publicToken}`} className="inline-block rounded-full bg-white px-6 py-3 font-semibold text-violet-800 shadow-sm">View your invoice</a></p>}
          {rep && <p className="text-center text-sm text-slate-500">Need a different day? <a href={`/contracts/${c.id}`} className="underline">Move the install date in the CRM</a>.</p>}
        </div>
      </main>
    );
  }

  const inv = c.invoices[0];
  const lender = lenderName(c), goodleap = !c.financingLender;
  const nextLenders = rep && signed && financing ? ["GoodLeap", ...(await otherLenders())].filter((l) => l !== lender && !c.financingDeclined.includes(l)) : [];
  const loan = signed && financing && goodleap ? await db.financingLoan.findFirst({ where: { quoteId: c.quoteId }, orderBy: { createdAt: "desc" } }) : null;
  // Training practice customers never reach GoodLeap: the rep practices with the "approved it" button instead.
  const practice = c.customer.isTest;
  const offers = !practice && signed && financing && goodleap && !r?.financingOk && (!loan || rep) && (await goodleapReady()) ? (await paymentOptions(Math.max(total - deposit, 0)).catch(() => null))?.options ?? [] : [];
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const pretty = (s: string | null) => (s ?? "").toLowerCase().replace(/_/g, " ");

  // One step per screen: sign → how to pay → deposit → financing → install date (then the welcome page above).
  // Proposals signed in the app arrive here already signed, so the customer signs only once.
  const changeable = signed && await canChoosePayment(c);
  const current = open ? "sign" : !r ? "none" : (!c.paymentChosenAt || (sp.step === "pay" && changeable)) ? "pay"
    : !r.depositOk ? "deposit" : financing && !r.financingOk ? "financing" : "install";
  const online = current === "deposit" && inv && (await onlinePayReady()) && c.depositWaiver !== "pending" ? await payableNow(inv.id) : null;
  const flow = ["sign", "pay", "deposit", ...(financing ? ["financing"] : []), "install"];
  const names: Record<string, string> = { pay: "Payment", sign: "Sign", deposit: "Deposit", financing: "Financing", install: "Install date" };
  const at = flow.indexOf(current);
  const btn = "rounded-xl bg-violet-700 px-6 py-3 text-base font-semibold text-white";
  const field = "mt-1 block w-full rounded-xl border border-slate-300 px-3 py-3 text-base";

  const [coAddress, coPhone, coRoc] = await Promise.all([getSetting("company.address"), getSetting("company.phone"), getSetting("company.roc")]);
  const company = ["Ryze Outdoor Creations", coAddress, coPhone, coRoc && `ROC #${coRoc.replace(/^#/, "")}`].filter(Boolean).join(" · ");
  // Rep only, on a financed deal: the lender turned the customer down (David, 2026-12-01). Go cash, or try another lender.
  const declinedBox = rep && financing && r ? (
    <details className="rounded-xl border border-red-200">
      <summary className="cursor-pointer list-none px-5 py-3 font-medium text-red-700">{lender} didn&apos;t approve</summary>
      <form action={financingDeclined} className="space-y-3 border-t border-red-100 px-5 py-4">
        {hidden}
        <p className="text-slate-700">What&apos;s next?</p>
        <div className="flex flex-wrap gap-2">
          <button name="next" value="cash" className={btn}>Pay with card or check ({cashPct}% deposit: {usd(Math.max(cashDeposit, r.depositPaid), 2)})</button>
          {nextLenders.map((l) => <button key={l} name="next" value={l} className="rounded-xl border border-slate-300 px-6 py-3 text-base font-semibold">Try {l}</button>)}
        </div>
        {!nextLenders.length && <p className="text-sm text-slate-500">To try another lender, add them in Settings &gt; Contracts.</p>}
      </form>
    </details>) : null;
  return (
    <main id="top" className="min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="h-10 w-10 rounded-lg bg-black object-contain" />
            <div><p className="font-semibold text-slate-900">{c.title}</p>
              <p className="text-xs text-slate-500">Contract #{c.number} · {c.customer.displayName}{p?.street1 && ` · ${p.street1}`}</p>
              <p className="text-xs text-slate-500">{company}</p></div>
          </div>
          {rep && <a href={`/contracts/${c.id}`} className="shrink-0 text-xs text-slate-500 underline">Back to CRM</a>}
        </div>

        {at >= 0 && (
          <ol className="flex gap-1.5" aria-label="Progress">
            {flow.map((f, i) => (
              <li key={f} className="flex-1">
                <div className={`h-1.5 rounded-full ${i < at ? "bg-green-500" : i === at ? "bg-violet-700" : "bg-slate-200"}`} />
                <p className={`mt-1 text-[11px] sm:text-xs ${i === at ? "font-semibold text-violet-800" : i < at ? "text-green-700" : "text-slate-400"}`}>{i < at ? "✓ " : ""}{names[f]}</p>
              </li>))}
          </ol>
        )}

        {changeable && (current === "deposit" || current === "financing") && (
          <p className="text-right text-sm text-slate-600">{financing ? `Financing with ${lender}` : "Paying by card or check"} ·{" "}
            <a href={`/c/${token}?${rep ? "present=1&" : ""}step=pay#top`} className="font-medium text-violet-700 underline">Change how you&apos;ll pay</a></p>)}
        {c.status === "void" && <div className="rounded-lg bg-slate-100 border border-slate-200 p-4">This contract is no longer active. Please contact us.</div>}
        {sp.error && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">Please type your name, sign in the box and tick the agreement to sign.</div>}
        {sp.payerror && <div className="rounded-lg bg-red-50 border border-red-200 p-4 text-red-800">{sp.payerror}</div>}
        {paidOnline && current !== "deposit" && <PayOnline amount={0} label="" result={paidOnline} />}

        {/* Step: how they'll pay */}
        {current === "pay" && (
          <form action={setPayment} data-tour="pay-choice" className={`${card} space-y-4`}>
            {hidden}
            <div>
              {signed && <p className="text-sm font-medium text-green-700">✓ Signed by {c.signerName}</p>}
              <h1 className="text-2xl font-bold text-slate-900">How would you like to pay?</h1>
              <p className="mt-1 text-slate-600">Contract price {usd(total, 2)}.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {([["cash", "Pay with a deposit", [`${cashPct}% deposit due now: ${usd(cashDeposit, 2)}`, "Credit card or check accepted (checks made out to Ryze Outdoor Creations)", `Balance of ${usd(total - cashDeposit, 2)} due as set out in the contract`]],
                ["financing", "Finance with GoodLeap", [`${finPct}% deposit due now on the project total: ${usd(finDeposit, 2)}`, "Pre-approval, and approved loan documents signed", `GoodLeap funding set up for the other ${usd(total - finDeposit, 2)}`]]] as const).map(([v, t, items]) => (
                <button key={v} name="method" value={v} className={`flex flex-col rounded-2xl border-2 p-5 text-left ${c.paymentMethod === v ? "border-violet-700 bg-violet-50" : "border-slate-200 hover:border-slate-300"}`}>
                  <span className="block text-lg font-semibold text-slate-900">{t}</span>
                  <ul className="mt-2 flex-1 space-y-1.5 text-sm text-slate-600">{items.map((i) => <li key={i} className="flex gap-2"><span className="text-violet-700">✓</span><span>{i}</span></li>)}</ul>
                  <span className="mt-4 inline-block text-sm font-semibold text-violet-700">Choose →</span>
                </button>))}
            </div>
          </form>
        )}

        {/* Step: review and sign */}
        {current === "sign" && (<>
          <div className="flex items-end justify-between gap-3">
            <div><h1 className="text-2xl font-bold text-slate-900">Review and sign</h1>
              <p className="text-slate-600">You&apos;ll choose how to pay right after signing.</p></div>
          </div>
          <article className="bg-white rounded-xl border border-slate-200 p-5"><ContractBody c={c} choices={{ cashPct, finPct }} /></article>
          <SignForm action={sign} token={token} present={rep} />
        </>)}

        {/* Step: deposit */}
        {current === "deposit" && r && (
          <section className={`${card} space-y-4`}>
            <div>
              <p className="text-sm font-medium text-green-700">✓ Signed by {c.signerName}</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">Deposit: {usd(deposit - r.depositPaid, 2)}</h1>
              <p className="text-slate-600">{inv && (inv.publicToken ? <><a href={`/i/${inv.publicToken}`} className="text-violet-700 underline">Invoice #{inv.number}</a>. </> : `Invoice #${inv.number}. `)}{financing ? `Financed projects still put the deposit down; ${lender} covers the rest after the job is done.` : "The balance is due as set out in the contract."}</p>
            </div>
            {c.depositWaiver === "pending" ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">{rep ? "Waiting for a manager to approve going ahead without a deposit. This screen moves on once they approve." : "Our office is reviewing your deposit. We'll be in touch."}</p>
            ) : rep ? (<>
              {online && online.amount > 0 && (<>
                <PayOnline amount={online.amount} label="Deposit" contract={token} present result={paidOnline} provider={(await onlineProvider())} cancelled={sp.stripe === "cancelled"} error={sp.payerror} />
                <p className="text-center text-xs text-slate-500">Hand the iPad to the customer to pay on the secure card page, or record a check or card-reader payment below.{" "}
                  <a href={`/c/${token}?present=1#top`} className="underline">Paid already? Refresh</a></p>
              </>)}
              {practice && <p data-tour="practice-deposit" className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">🎓 Practice customer: no card is ever charged. On a real deal, the customer pays the deposit on the secure card page right here (or you record a check). For practice, tap Record deposit below.</p>}
              <form action={collectDeposit} data-tour="record-deposit" className="grid gap-3 sm:grid-cols-3">
                {hidden}
                <label className="text-sm font-medium text-slate-700">Amount<input name="amount" defaultValue={Math.max(deposit - r.depositPaid, 0).toFixed(2)} inputMode="decimal" className={field} /></label>
                <label className="text-sm font-medium text-slate-700">Paid by<select name="method" className={field}><option value="card">Card</option><option value="check">Check</option><option value="cash">Cash</option><option value="ach">Bank transfer</option></select></label>
                <label className="text-sm font-medium text-slate-700">Check # or receipt #<input name="reference" className={field} /></label>
                <button className={`${btn} sm:col-span-3`}>Record deposit and continue</button>
              </form>
              <details className="text-sm">
                <summary className="cursor-pointer text-slate-600">No deposit today? Ask a manager</summary>
                <form action={askNoDeposit} className="mt-3 flex flex-wrap items-end gap-3">
                  {hidden}
                  <label className="flex-1 text-sm">Why no deposit?<input name="reason" required placeholder="e.g. Customer pays by check on Monday" className={field} /></label>
                  <button className="rounded-xl border border-slate-300 px-4 py-3 font-medium">Send for approval</button>
                </form>
                <p className="mt-2 text-xs text-slate-500">The deal stays at its current stage until a manager approves.</p>
              </details>
            </>) : online && online.amount > 0 ? (<>
              <PayOnline amount={online.amount} label="Deposit" contract={token} result={paidOnline} provider={(await onlineProvider())} cancelled={sp.stripe === "cancelled"} error={sp.payerror} />
              <p className="text-sm text-slate-600">Prefer to pay by check? Make it out to <b>Ryze Outdoor Creations</b> and give it to your project consultant.</p>
            </>) : <p className="text-slate-600">Thank you, {first}! Your project consultant will collect the deposit by card, check or bank transfer. Questions? Just reply to the message we sent you.</p>}
            {financing && !r.financingOk && declinedBox}
          </section>
        )}

        {/* Step: GoodLeap financing */}
        {current === "financing" && r && (
          <section className={`${card} space-y-4`}>
            <div>
              <p className="text-sm font-medium text-green-700">✓ Signed{r.depositPaid > 0 ? ` · ✓ Deposit of ${usd(r.depositPaid, 2)} received` : ""}</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">{lender} financing: {usd(total - (c.depositWaiver === "approved" ? 0 : deposit), 2)}</h1>
              {c.financingDeclined.length > 0 && rep && <p className="text-sm text-red-700">Didn&apos;t approve: {c.financingDeclined.join(", ")}.</p>}
              {!goodleap ? (
                <p className="text-slate-600">{rep ? `Apply with ${lender} as usual, then mark it approved below.` : `Your project consultant will help you apply with ${lender}. We'll move ahead as soon as they approve it.`}</p>
              ) : loan ? (
                <p className="text-slate-600">{loan.goodleapLoanId ? `Application received by GoodLeap (${pretty(loan.status)}).` : `Application emailed to ${loan.shareEmail}.`}{" "}
                  {rep ? "Once GoodLeap approves it, this moves on by itself, or mark it approved below." : "Check your email to finish it. We'll move ahead as soon as GoodLeap approves it."}
                  {loan.shareLink && !loan.goodleapLoanId && <> <a href={loan.shareLink} className="font-medium text-violet-700 underline">{rep ? "Open the application on this iPad" : "Open your application"}</a></>}</p>
              ) : <p className="text-slate-600">{rep ? "Send GoodLeap's secure application to the customer's email. They apply on their phone; RyzeOS never sees their SSN or income." : "Apply with GoodLeap: we'll email you their secure application. It takes a few minutes on your phone."}</p>}
            </div>
            {sp.sent && <p className="rounded-lg bg-green-50 p-3 text-green-800">Application sent. Check the email inbox for a message from GoodLeap.</p>}
            {sp.applied && <p className="rounded-lg bg-green-50 p-3 text-green-800">Back from GoodLeap. Once it approves, this moves on by itself. Tap Check GoodLeap now to see the decision.</p>}
            {offers.length > 0 && (
              <form action={startFinancing} className="grid gap-3 sm:grid-cols-2">
                {hidden}
                <label className="text-sm font-medium text-slate-700">Loan program<select name="offerId" className={field}>
                  {offers.map((o) => <option key={o.offerId} value={o.offerId}>{o.name}{o.monthly ? ` ($${o.monthly.toFixed(2)}/mo)` : ""}</option>)}</select></label>
                <label className="text-sm font-medium text-slate-700">{rep ? "Customer email" : "Your email"}<input name="email" type="email" required defaultValue={loan?.shareEmail ?? c.customer.email ?? ""} className={field} /></label>
                {rep && <button name="here" value="1" className={`${btn} sm:col-span-2`}>
                  <span className="block">Apply now on this iPad</span>
                  <span className="block text-xs font-normal opacity-80">Pass device to homeowner</span>
                </button>}
                <button className={rep ? "rounded-xl border border-slate-300 px-5 py-3 font-medium sm:col-span-2" : `${btn} sm:col-span-2`}>{loan ? "Email it again" : rep ? "Email the application instead" : "Email application"}</button>
              </form>
            )}
            {practice && <p className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">🎓 Practice customer: nothing goes to GoodLeap. On a real deal you&apos;d send the application here. Tap the green button to practice the next step.</p>}
            {!practice && goodleap && !offers.length && !loan && <p className="text-sm text-slate-500">{rep ? "GoodLeap isn't connected yet, so send the application from GoodLeap as usual, then mark it approved here." : "Your project consultant will send your GoodLeap application."}</p>}
            {rep && (
              <form action={financingStatus} className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {hidden}
                {loan && <button className="rounded-xl border border-slate-300 px-5 py-3 font-medium">Check GoodLeap now</button>}
                <button name="approved" value="1" className="rounded-xl bg-green-700 px-5 py-3 font-semibold text-white">{lender} approved it → continue</button>
              </form>
            )}
            {declinedBox}
          </section>
        )}

        {/* Step: install date */}
        {current === "install" && r && (
          <section className={`${card} space-y-4`}>
            <div>
              <p className="text-sm font-medium text-green-700">✓ Signed · ✓ Deposit{financing ? " · ✓ Financing approved" : ""}</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">{rep ? "Pick the install date" : "You're all set to schedule!"}</h1>
              <p className="text-slate-600">{rep ? "Choose the day together. This wins the deal and puts the project in production as Scheduled By Rep, with the install on the calendar." : "Your project consultant will reach out to pick your install date."}</p>
            </div>
            {rep && gate && <InstallPhotos customerId={c.customerId} have={gate.have} need={gate.need} requirements={gate.requirements} missing={gate.missing} designs={gate.designs} big />}
            {rep && (
              <form action={pickInstallDate} data-tour="install-date" className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                {hidden}
                <label className="text-sm font-medium text-slate-700">Install day<input type="date" name="day" required min={today} className={field} /></label>
                <button disabled={!!gate && !gate.ok} className={`${btn} disabled:opacity-40`}>Book install</button>
              </form>
            )}
          </section>
        )}

        {/* After signing, the contract is still there to look at */}
        {signed && (
          <details className="rounded-xl border border-slate-200 bg-white p-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">View the signed contract</summary>
            <div className="mt-4"><ContractBody c={c} choices={{ cashPct, finPct }} /></div>
          </details>
        )}
      </div>
    </main>
  );
}
