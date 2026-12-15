import { notFound, redirect } from "next/navigation";
import { alertChangesRequested, alertQuoteApproved, alertQuoteViewed, isBotAgent } from "@/lib/alerts";
import { after } from "next/server";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { quoteApprovedMessage } from "@/lib/customer-messages";
import { audit } from "@/lib/audit";
import { optionTotals, applyDiscount } from "@/lib/quote-math";
import { date, phone as fmtPhone } from "@/lib/format";
import { advanceDeal } from "@/lib/sales-flow";
import { getSetting } from "@/lib/settings";
import { goodleapReady, refreshMonthlyFactor, savedMonthlyFactor } from "@/lib/goodleap";
import { applyPick, selectionsForLines } from "@/lib/selections";
import { recalc } from "@/app/(app)/quotes/actions";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createContractFromQuote, sendContract, signContract, depositPercentFor } from "@/lib/contracts";
import { NextSteps } from "@/components/next-steps";
import { BANNER_GRADIENT, proposalBanner } from "@/lib/proposal-banner";
import { QuoteProposal, type ProposalOption } from "@/components/quote-proposal";
import { PergolaShowcase } from "@/components/pergola/pergola-showcase";
import { BbqShowcase } from "@/components/bbq/bbq-showcase";
import { bbqChoices, kitchenProducts } from "@/lib/bbq";
import { bbqPalette, cleanBbq } from "@/lib/bbq-design";
import { pergolaChoices } from "@/lib/pergola";
import { pergolasOf, pergolaImageSource, designPalette } from "@/lib/pergola-design";
import { isDesignPic } from "@/lib/option-designs";

// Public customer page for a quote. No login; the unguessable token is the key. ?present=1 is the rep's in-home mode.

export const metadata: Metadata = { title: "Your Ryze proposal", robots: { index: false, follow: false } };
const BRAND = "#6d28d9"; // Ryze purple, from the logo (cyan / purple / pink)
const UNIT: Record<string, string> = { EACH: "", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hr" };

/** Saves a color/material pick as the customer (or rep, in Present mode) taps a swatch. */
async function pickSelection(token: string, lineItemId: string, groupId: string, optionId: string) {
  "use server";
  const q = await db.quote.findUnique({ where: { publicToken: token }, select: { id: true, status: true, expiresAt: true } });
  if (!q || ["approved", "converted", "archived"].includes(q.status) || (q.expiresAt && q.expiresAt < new Date())) return;
  const line = await db.quoteLineItem.findFirst({ where: { id: lineItemId, option: { quoteId: q.id } }, select: { id: true } });
  if (!line) return;
  await applyPick(line.id, groupId, optionId || null, "customer");
  await recalc(q.id);
}

async function respond(formData: FormData) {
  "use server";
  const token = String(formData.get("token"));
  const back = `/q/${token}${formData.get("present") ? "?present=1" : ""}`;
  const q = await db.quote.findUnique({ where: { publicToken: token } });
  if (!q || ["approved", "converted", "archived"].includes(q.status)) redirect(back);
  if (q.expiresAt && q.expiresAt < new Date()) redirect(back);
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0] ?? null;
  if (formData.get("intent") === "changes") {
    const message = String(formData.get("message") ?? "").trim().slice(0, 2000);
    await db.quote.update({ where: { id: q.id }, data: { status: "changes_requested" } });
    await db.activity.create({ data: { type: "quote_changes_requested", body: `${name || "Customer"} asked for changes on quote #${q.number}: ${message}`, customerId: q.customerId, opportunityId: q.opportunityId } });
    await advanceDeal(q.opportunityId, "follow_up", `customer asked for changes on quote #${q.number}`);
    await alertChangesRequested(q.id, { name, message }).catch((e) => console.error("changes alert failed", e));
    await audit(null, "quote", q.id, "customer_changes_requested", { name, ip });
    redirect(back);
  }
  const optionId = String(formData.get("optionId"));
  // Color/material picks ride along with the approval too (in case a tap's save hadn't finished).
  for (const s of formData.getAll("sel").map(String)) {
    const [lineId, groupId, pickId] = s.split("|");
    const own = lineId && groupId && pickId ? await db.quoteLineItem.findFirst({ where: { id: lineId, option: { quoteId: q.id } }, select: { id: true } }) : null;
    if (own) await applyPick(own.id, groupId, pickId, "customer").catch(() => null);
  }
  const option = await db.quoteOption.findFirst({ where: { id: optionId, quoteId: q.id }, include: { lineItems: true } });
  const signature = String(formData.get("signature") ?? "");
  if (!option || !name || !signature.startsWith("data:image/png;base64,") || signature.length > 400_000 || formData.get("agree") !== "on") redirect(`${back}${back.includes("?") ? "&" : "?"}error=1`);
  const addOns = new Set(formData.getAll("addOn").map(String));
  const choices = new Set(formData.getAll("choice").map(String));
  // Chosen lines become part of the job; unchosen alternatives and add-ons stay optional (kept for the record).
  const keep = option.lineItems.filter((l) => (l.choiceGroup ? choices.has(l.id) : !l.isOptional || addOns.has(l.id)));
  const groups = new Set(option.lineItems.filter((l) => l.choiceGroup).map((l) => l.choiceGroup));
  for (const g of groups) if (!keep.some((l) => l.choiceGroup === g)) redirect(`${back}${back.includes("?") ? "&" : "?"}error=1`);
  // Every color/material on what they're getting has to be picked before they can sign.
  if (await db.lineSelection.count({ where: { lineItemId: { in: keep.map((l) => l.id) }, optionId: null } })) redirect(`${back}${back.includes("?") ? "&" : "?"}error=colors`);
  // A "sign today" offer counts if it's approved and still running; it becomes part of the discount.
  const incentive = q.incentiveAmount && q.incentiveStatus === "approved" && q.incentiveExpiresAt && q.incentiveExpiresAt > new Date() ? Number(q.incentiveAmount) : 0;
  const discount = Number(q.discount) + incentive;
  const total = applyDiscount(optionTotals(keep.map((l) => ({ ...l, isOptional: false }))).price, discount).total;
  await db.$transaction([
    db.quoteOption.updateMany({ where: { quoteId: q.id }, data: { selected: false } }),
    db.quoteOption.update({ where: { id: option.id }, data: { selected: true } }),
    ...option.lineItems.map((l) => db.quoteLineItem.update({ where: { id: l.id }, data: { isOptional: !keep.includes(l) } })),
    db.quote.update({ where: { id: q.id }, data: { status: "approved", approvedAt: new Date(), approvedOptionId: option.id, approvedByName: name, approvedSignature: signature, total,
      ...(incentive ? { discount, discountStatus: "approved", incentiveStatus: "used" } : {}) } }),
    ...(q.opportunityId ? [db.opportunity.update({ where: { id: q.opportunityId }, data: { value: total } })] : []),
  ]);
  const extras = [addOns.size ? `${addOns.size} upgrade(s)` : null, choices.size ? `choices: ${keep.filter((l) => l.choiceGroup).map((l) => l.name).join(", ")}` : null].filter(Boolean).join("; ");
  await db.activity.create({ data: { type: "quote_approved", body: `${name} signed and approved ${option.name} on quote #${q.number} for $${total.toLocaleString("en-US", { minimumFractionDigits: 2 })}${extras ? ` (${extras})` : ""}${formData.get("present") ? " in person" : ""}`,
    customerId: q.customerId, opportunityId: q.opportunityId } });
  await advanceDeal(q.opportunityId, "contract_pending", `customer approved quote #${q.number}`);
  await alertQuoteApproved(q.id, { total, signer: name, inPerson: !!formData.get("present") }).catch((e) => console.error("approval alert failed", e));
  await audit(null, "quote", q.id, "customer_approved", { name, ip, optionId: option.id, addOns: [...addOns], choices: [...choices], present: !!formData.get("present"), incentive });
  // The contract comes next, already filled in, on the same screen: in Present mode for the rep on the iPad,
  // and on the customer's own device too (the contract is made by the system then).
  let next = back;
  const s = formData.get("present") ? await getSession() : null;
  const rep = s && can(s.perms, "contracts", "create") ? s.user.id : null;
  try {
    // One signature: the signature on the proposal also signs the contract (same scope, price and terms they just read).
    const c = await createContractFromQuote(q.id, { paymentMethod: "cash" }, rep);
    const ctoken = await sendContract(c.id, rep);
    const h = await headers();
    await signContract(ctoken, { name, signature, ip, agent: h.get("user-agent") });
    next = `/c/${ctoken}${rep ? "?present=1" : ""}`;
  } catch { /* fall back to the approved proposal; the office makes the contract */ }
  // "Thank you, your proposal is approved" text/email (Settings > Customer messages), with the signed agreement's link.
  await quoteApprovedMessage(q.id, rep);
  redirect(next);
}

export default async function PublicQuote({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; present?: string }> }) {
  const { token } = await params;
  const { error, present } = await searchParams;
  const q = await db.quote.findUnique({ where: { publicToken: token }, include: { customer: true, property: true, contract: { select: { publicToken: true, status: true } },
    images: { select: { id: true, optionId: true, lineItemId: true, source: true }, orderBy: { createdAt: "desc" } },
    opportunity: { select: { owner: { select: { name: true, email: true, phone: true } } } },
    options: { orderBy: { order: "asc" }, include: { lineItems: { orderBy: { order: "asc" } } } } } });
  if (!q) notFound();
  // Only the customer counts as a view: not Present mode, not someone on the team signed in, and not a link preview / email scanner.
  const customerView = !present && !isBotAgent((await headers()).get("user-agent")) && !(await getSession());
  if (customerView) {
    const firstView = !q.viewedAt;
    if (firstView) {
      await db.quote.update({ where: { id: q.id }, data: { viewedAt: new Date(), status: q.status === "sent" ? "viewed" : q.status } });
      await db.activity.create({ data: { type: "quote_viewed", body: `Customer opened quote #${q.number}`, customerId: q.customerId, opportunityId: q.opportunityId } });
    }
    // 👀 alert to the rep (Settings › Automations › Quote alerts), after the page is sent so the customer never waits on it.
    after(() => alertQuoteViewed(q.id, firstView));
  }
  const done = ["approved", "converted"].includes(q.status);
  const expired = !done && !!q.expiresAt && q.expiresAt < new Date();
  const rep = q.opportunity?.owner ?? (q.createdById ? await db.user.findUnique({ where: { id: q.createdById }, select: { name: true, email: true, phone: true } }) : null);
  const showLinePrices = Number(await getSetting("quotes.showLinePrices")) === 1;
  const productIds = [...new Set(q.options.flatMap((o) => o.lineItems.map((l) => l.productId)).filter((x): x is string => !!x))];
  const withPhotos = productIds.length ? await db.product.findMany({ where: { id: { in: productIds }, imageMime: { not: null } }, select: { id: true, updatedAt: true } }) : [];
  const productImg = new Map(withPhotos.map((p) => [p.id, `${p.id}?v=${p.updatedAt.getTime()}`]));

  const [cashPct, finPct, contractTerms, coAddress, coPhone, coRoc] = await Promise.all([depositPercentFor("cash"), depositPercentFor("financing"), getSetting("contracts.terms"),
    getSetting("company.address"), getSetting("company.phone"), getSetting("company.roc")]);
  const sels = await selectionsForLines(q.options.flatMap((o) => o.lineItems));
  // Price raise (src/lib/price-raise.ts): upgrade prices go up by the same % the line does once picked
  const raiseM = 1 + Number(q.raisePercent ?? 0) / 100;
  if (raiseM !== 1) for (const v of sels.values()) for (const g of v) { g.applied = Math.round(g.applied * raiseM * 100) / 100; for (const o of g.options) o.unitDiff = Math.round(o.unitDiff * raiseM * 100) / 100; }
  // Once approved, show only what they picked.
  const shown = done && q.approvedOptionId ? q.options.filter((o) => o.id === q.approvedOptionId) : q.options;
  const options: ProposalOption[] = shown.filter((o) => o.lineItems.length).map((o) => ({
    id: o.id, name: o.name, imageUrl: (() => { const img = q.images.find((i) => i.optionId === o.id && !i.lineItemId && !i.source?.startsWith("arcsitepdf:") && !isDesignPic(i.source)); return img ? `/q/${token}/image/${img.id}` : null; })(),
    lines: o.lineItems.filter((l) => !(done && l.isOptional)).map((l) => ({ id: l.id, name: l.name, description: l.description, qty: Number(l.quantity), unit: UNIT[l.unit] ?? "", qtyNote: l.qtyNote,
      unitPrice: Number(l.unitPrice), amount: Math.round(Number(l.quantity) * Number(l.unitPrice) * 100) / 100, isOptional: done ? false : l.isOptional, choiceGroup: done ? null : l.choiceGroup,
      section: l.section, selections: sels.get(l.id) ?? [], imageUrl: (() => { const img = q.images.find((i) => i.lineItemId === l.id); return img ? `/q/${token}/image/${img.id}` : l.productId && productImg.get(l.productId) ? `/q/${token}/product/${productImg.get(l.productId)}` : null; })() })),
  }));
  // Monthly payment: GoodLeap's lowest payment for a typical total, scaled as choices change.
  let monthlyFactor: number | null = null;
  const ref = Math.max(...q.options.map((o) => optionTotals(o.lineItems).price), 0);
  if (ref > 0 && !done) {
    // Never hold the proposal up on GoodLeap: use the saved rate, and refresh it after the page is sent.
    const saved = await savedMonthlyFactor();
    monthlyFactor = saved.factor;
    if (saved.stale && (await goodleapReady())) after(() => refreshMonthlyFactor(ref));
  }
  // Financing always starts with the deposit (10% down by default); the monthly is on the rest.
  const downPercent = Number(await getSetting("contracts.depositPercent"));
  if (monthlyFactor) monthlyFactor *= 1 - downPercent / 100;
  const incentive = !done && q.incentiveAmount && q.incentiveStatus === "approved" && q.incentiveExpiresAt && q.incentiveExpiresAt > new Date()
    ? { amount: Number(q.incentiveAmount), label: q.incentiveLabel ?? "Sign today and save", endsAt: q.incentiveExpiresAt.toISOString() } : null;
  const yardImg = q.images.find((i) => i.source === "yard");
  const timeline = await getSetting("proposal.timeline");
  const addr = q.property?.street1 ? [q.property.street1, q.property.city].filter(Boolean).join(", ") : null;
  const first = q.customer.firstName || q.customer.displayName.split(/\s+/)[0];

  // The same banner for every client (Settings > Presentation); the job's drawing shows under "Your project" instead.
  const banner = await proposalBanner();
  // The rep's 3D pergola and BBQ designs (2026-12-03), one set per option (David 2026-12-15): the client sees the design
  // of the option they're looking at. Item prices and costs are left out of what the browser gets.
  const withPergola = shown.filter((o) => pergolasOf(o.pergolaDesign).length), withBbq = shown.filter((o) => o.bbqDesign);
  const [pChoices, bChoices, kp] = await Promise.all([withPergola.length ? pergolaChoices() : null, withBbq.length ? bbqChoices() : null, withBbq.length ? kitchenProducts(false) : null]);
  const bbq: Record<string, React.ReactNode> = {};
  if (bChoices && kp) for (const o of withBbq) {
    const design = cleanBbq(o.bbqDesign);
    const img = q.images.find((i) => i.source === "bbq3d" && i.optionId === o.id);
    bbq[o.id] = <BbqShowcase design={design} palette={bbqPalette(design, bChoices)} brand={BRAND} imageUrl={img ? `/q/${token}/image/${img.id}` : null}
      accessories={kp.accessories.map((a) => ({ ...a, price: 0, description: null }))} />;
  }
  // more than one pergola (David 2026-12-05): each one with its own picture, numbered
  const pergola: Record<string, React.ReactNode> = {};
  if (pChoices) for (const o of withPergola) {
    const list = pergolasOf(o.pergolaDesign);
    pergola[o.id] = <div className="space-y-6">{list.map((d, n) => {
      const img = q.images.find((i) => i.source === pergolaImageSource(n) && i.optionId === o.id);
      return <div key={n} className="space-y-2">{list.length > 1 && <h4 className="text-lg font-semibold text-slate-900">Pergola {n + 1}</h4>}
        <PergolaShowcase design={d} palette={designPalette(d, pChoices)} imageUrl={img ? `/q/${token}/image/${img.id}` : null} brand={BRAND} /></div>;
    })}</div>;
  }

  return (
    <main style={{ ["--brand" as string]: BRAND }} className="min-h-screen bg-[#ecebe7] pb-10 print:bg-white">
      <div className="mx-auto max-w-5xl space-y-8 px-3 pt-4 sm:px-6 sm:pt-6">
        {present && <a href={`/quotes/${q.id}`} className="inline-block text-xs text-slate-500 underline print:hidden">← Back to CRM</a>}
        {q.contract?.publicToken && q.contract.status !== "void" && (
          <a href={`/c/${q.contract.publicToken}${present ? "?present=1" : ""}`} className="flex items-center justify-between gap-3 rounded-2xl bg-violet-700 px-5 py-4 font-medium text-white print:hidden">
            <span>{q.contract.status === "signed" ? "Your contract is signed. See your next steps" : "Next step: review and sign your contract"}</span><span aria-hidden>→</span></a>)}
        <section className="overflow-hidden rounded-[2rem] bg-white">
          <div className={`relative h-48 sm:h-72 ${BANNER_GRADIENT}`}>
            {banner.url && <img src={banner.url} alt="" className={`absolute inset-0 h-full w-full object-cover ${banner.position}`} />}
            <img src="/ryze-logo.png" alt="Ryze Outdoor Creations" className="absolute left-4 top-4 h-24 w-24 rounded-2xl bg-black object-contain shadow-lg ring-4 ring-white/90 sm:left-8 sm:top-8 sm:h-36 sm:w-36" />
          </div>
          {(coAddress || coPhone || coRoc) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-100 px-5 py-3 text-sm text-slate-600 sm:px-8">
              <span className="font-semibold text-slate-900">Ryze Outdoor Creations</span>
              {coAddress && <a href={`https://maps.google.com/?q=${encodeURIComponent(coAddress)}`} target="_blank" rel="noreferrer" className="hover:underline">📍 {coAddress}</a>}
              {coPhone && <a href={`tel:${coPhone.replace(/[^\d+]/g, "")}`} className="text-[var(--brand)]">📞 {fmtPhone(coPhone)}</a>}
              {coRoc && <span>ROC #{coRoc.replace(/^#/, "")}</span>}
            </div>
          )}
          <div className="grid gap-6 p-5 sm:grid-cols-[1fr_auto] sm:p-8">
            <div className="space-y-4">
              <h1 className="text-3xl font-semibold text-slate-900">{q.title ?? "Your outdoor project"}</h1>
              {rep && (
                <p className="flex flex-wrap items-center gap-3 text-slate-700"><span className="grid h-10 w-10 place-items-center rounded-full bg-slate-100">👤</span>Presented by
                  <span className="rounded-full bg-[var(--brand)] px-3.5 py-1 font-medium text-white">{rep.name}</span></p>
              )}
              <p className="flex items-center gap-3 text-slate-700"><span className="grid h-10 w-10 place-items-center rounded-full bg-slate-100">📅</span>{date(q.sentAt ?? q.createdAt)}{q.expiresAt && !done ? <span className="text-slate-500">· valid until {date(q.expiresAt)}</span> : null}</p>
              {addr && <p className="flex items-center gap-3 text-slate-700"><span className="grid h-10 w-10 place-items-center rounded-full bg-slate-100">📍</span>{addr}</p>}
            </div>
            <div className="space-y-1 text-sm sm:text-right">
              <p className="text-slate-500">Prepared for</p><p className="text-lg font-medium text-slate-900">{q.customer.displayName}</p>
              <p className="text-slate-500">Proposal #{q.number}</p>
              {rep && (<div className="pt-3"><p className="font-medium text-slate-900">Contact</p>
                {rep.phone && <p><a href={`tel:${rep.phone}`} className="text-[var(--brand)]">{fmtPhone(rep.phone)}</a></p>}
                {rep.email && <p><a href={`mailto:${rep.email}`} className="text-[var(--brand)]">{rep.email}</a></p>}</div>)}
            </div>
          </div>
        </section>

        {!done && !expired && <p className="px-1 text-lg text-slate-700">Hi {first}, thanks for having us out. Here&apos;s your design and pricing. Try the options below and the price updates as you go. When you&apos;re ready, approve and sign.</p>}
        {done && (
          <div className="rounded-3xl bg-green-50 p-6 text-green-900">
            <p className="text-lg font-semibold">Thank you{q.approvedByName ? `, ${q.approvedByName}` : ""}! 🎉</p>
            <p>You approved this proposal on {date(q.approvedAt)}. We&apos;ll be in touch about your contract and schedule.</p>
            {q.approvedSignature && <img src={q.approvedSignature} alt="Your signature" className="mt-3 h-16 rounded bg-white p-1" />}
          </div>
        )}
        {q.status === "changes_requested" && <div className="rounded-3xl bg-amber-50 p-5 text-amber-900">Thanks, we got your change request and will send an updated proposal.</div>}
        {expired && <div className="rounded-3xl bg-white p-5">This proposal has expired. Please contact us for updated pricing.</div>}
        {error && <div className="rounded-3xl bg-red-50 p-5 text-red-800">{error === "colors" ? "Please choose every color and material before signing." : "Please type your name, sign, and tick the box to approve."}</div>}
        {/* Description of work the rep wrote (David 2026-12-09); the crew sees the same words on the work order */}
        {q.workDescription && (
          <section className="rounded-3xl bg-white p-5 sm:p-8" data-testid="work-description">
            <h2 className="text-xl font-semibold text-slate-900">Scope of work</h2>
            <p className="mt-2 whitespace-pre-wrap leading-relaxed text-slate-700">{q.workDescription}</p>
          </section>
        )}
        {options.length ? (
          <QuoteProposal token={token} options={options} discount={Number(q.discount)} showLinePrices={showLinePrices} monthlyFactor={monthlyFactor} downPercent={downPercent} incentive={incentive} yardUrl={yardImg ? `/q/${token}/image/${yardImg.id}` : null} pergola={pergola} bbq={bbq}
            nextSteps={<NextSteps text={timeline} done={done ? 1 : 0} />}
            termsText={contractTerms}
            terms={<div className="space-y-2 text-sm">
              <p className="font-medium text-slate-900">Deposit: {cashPct}% if paying by card or check, or {finPct}% if financing with GoodLeap. You&apos;ll choose right after signing.</p>
              <details className="rounded-xl border border-slate-200 bg-white"><summary className="cursor-pointer px-3 py-2.5 font-medium text-[var(--brand)]">Read the contract terms</summary>
                <div className="max-h-72 overflow-y-auto whitespace-pre-wrap border-t border-slate-100 px-3 py-2 text-slate-700">{contractTerms}</div></details>
            </div>}
            locked={done || expired} approvedOptionId={done ? q.approvedOptionId : null} present={!!present} respond={respond} onSelect={pickSelection} />
        ) : <p className="text-slate-600">This proposal is still being prepared.</p>}
        <footer className="pt-2 text-center text-xs text-slate-500">Ryze Outdoor Creations · Arizona</footer>
      </div>
    </main>
  );
}
