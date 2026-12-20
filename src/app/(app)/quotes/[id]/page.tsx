import Link from "next/link";
import { emailReady, siteUrl } from "@/lib/email";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PaymentOptions } from "@/components/payment-options";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { can, canDeleteQuote, canSeeCosts } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { optionTotals, applyDiscount, bestOption, offOriginal, raiseTotal } from "@/lib/quote-math";
import { usd, date } from "@/lib/format";
import { createContract } from "../../contracts/actions";
import { goodleapPlans, concession } from "@/lib/goodleap-plans";
import { OWNER_TIER_PERCENT, canApproveDiscount, discountTier, tierLabel } from "@/lib/discount-ladder";
import { addLine, addOption, approveDiscount, copyQuote, deleteLine, deleteQuote, deleteOption, approveIncentive, presentQuote, renameOption, sendQuote, setDiscount, setGoodleapPlan, setIncentive, setLineSelection, setOutOfTown, setRaise, setWorkDescription, updateLine, uploadYardPhoto } from "../actions";
import { townRates } from "@/lib/out-of-town";
import { selectionsForLines, type LineSelectionView } from "@/lib/selections";
import { optionHasPergola, pergolaSendBlock } from "@/lib/pergola";
import { createDrawing } from "@/app/(app)/drawings/actions";
import { designChecklist, MAX_PERGOLAS, pergolaImageSource, pergolasOf } from "@/lib/pergola-design";
import { removePergolaDesign } from "./pergola/actions";
import { removeBbqDesign } from "./bbq/actions";
import { accessoryMap, bbqSendBlock, kitchenProducts } from "@/lib/bbq";
import { bbqChecklist, cleanBbq } from "@/lib/bbq-design";
import { AddressPicker } from "@/components/address-picker";
import { PROPERTY_ORDER, addressOption } from "@/lib/properties";
import { WORK_DESC_LOCKED } from "@/lib/work-description";
import { ghlReady } from "@/lib/highlevel";
import { QuoteTextButton } from "@/components/quote-text-button";
import { StartGate } from "@/components/start-gate";

const PERGOLA_PREFIX: Record<string, string> = { postColor: "Posts", rafterColor: "Rafters", ceilingColor: "Ceiling", fanSpots: "Fans", lightSpots: "Lights" };
const UNIT: Record<string, string> = { EACH: "each", SQFT: "sq ft", LINFT: "lin ft", HOUR: "hour" };
const input = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
const btn = "rounded-lg px-4 py-2 text-sm font-medium";
// Line item fields: tall enough for a finger on the iPad, 16px text on phones so iOS doesn't zoom in.
const field = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm tabular-nums outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 disabled:bg-slate-50 disabled:text-slate-500";

/** A labelled box with an optional $ in front and a unit (sq ft, each) inside on the right, so the unit always sits with its number. */
function Num({ label, name, value, prefix, suffix, disabled, placeholder, required }: { label: string; name: string; value?: number; prefix?: string; suffix?: string; disabled?: boolean; placeholder?: string; required?: boolean }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      <span className="relative block">
        {prefix && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">{prefix}</span>}
        <input name={name} type="number" step="any" inputMode="decimal" defaultValue={value} disabled={disabled} placeholder={placeholder} required={required}
          className={`${field} ${prefix ? "pl-7" : ""} ${suffix ? "pr-16" : ""}`} />
        {suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate-500">{suffix}</span>}
      </span>
    </label>
  );
}

export default async function QuoteEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ option?: string; finok?: string; finerror?: string; delerror?: string; sendok?: string; senderror?: string }> }) {
  const session = await requireAccess("quotes");
  const { perms } = session;
  const { id } = await params;
  const { option: optionParam, finok, finerror, delerror, sendok, senderror } = await searchParams;
  const [emailOn, ryzeLine] = await Promise.all([emailReady(), ghlReady()]);
  const q = await db.quote.findUnique({ where: { id }, include: { customer: { include: { properties: { orderBy: PROPERTY_ORDER } } }, property: true, contract: { select: { id: true, number: true, status: true } },
    options: { orderBy: { order: "asc" }, include: { lineItems: { orderBy: { order: "asc" } } } } } });
  if (!q) notFound();
  await assertCustomer(session, q.customerId);
  const [products, minMargin, discountLimit, depositPercent, maxRaise] = await Promise.all([
    db.product.findMany({ where: { active: true }, orderBy: { name: "asc" }, omit: { imageData: true } }),
    getSetting("quotes.minMarginPercent"), getSetting("quotes.discountApprovalPercent"), getSetting("contracts.depositPercent"), getSetting("quotes.maxRaisePercent"),
  ]);
  const edit = can(perms, "quotes", "edit");
  const rates = await townRates();
  const townLines = q.options.flatMap((o) => o.lineItems).filter((l) => l.townUp && Number(l.townUp) > 0).length;
  const townLocked = ["approved", "converted", "archived"].includes(q.status);
  const costs = canSeeCosts(perms);
  const approver = can(perms, "quotes", "approve");
  const opt = q.options.find((o) => o.id === optionParam) ?? q.options[0];
  const [sels, lookGroups] = opt ? await Promise.all([selectionsForLines(opt.lineItems), db.selectionGroup.findMany({ orderBy: [{ order: "asc" }, { name: "asc" }], select: { id: true, name: true } })])
    : [new Map<string, LineSelectionView[]>(), [] as { id: string; name: string }[]];
  // Yard photos are optional since 2026-11-30 (David): photos are required when the install is scheduled instead.
  const [yardPhotos, drawing, drawingPdf] = await Promise.all([
    db.quoteImage.findMany({ where: { quoteId: q.id, source: "yard" }, select: { id: true }, orderBy: { createdAt: "asc" } }),
    // The ArcSite drawing picture for the option on screen (saved when the design came over).
    opt ? db.quoteImage.findFirst({ where: { quoteId: q.id, optionId: opt.id, lineItemId: null, OR: [{ source: { startsWith: "arcsite:" } }, { source: { startsWith: "sitemap:" } }] }, select: { id: true, source: true }, orderBy: { createdAt: "desc" } }) : null,
    opt ? db.quoteImage.findFirst({ where: { quoteId: q.id, optionId: opt.id, lineItemId: null, source: { startsWith: "arcsitepdf:" } }, select: { id: true }, orderBy: { createdAt: "desc" } }) : null]);
  // The RyzeOS site drawing this option came from (Edit drawing button).
  const siteDrawing = opt ? await db.siteDrawing.findFirst({ where: { optionId: opt.id }, select: { id: true, name: true } }) : null;
  const incentiveLive = !!q.incentiveAmount && !!q.incentiveExpiresAt && q.incentiveExpiresAt > new Date();
  const ends = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const t = optionTotals(opt.lineItems);
  const tAll = optionTotals(opt.lineItems, true);
  const best = Math.max(0, ...q.options.map((o) => optionTotals(o.lineItems).price));
  // the rep typed a percent: show it back as a percent (David 2026-12-17)
  const discPct = q.discountPercent != null ? Number(q.discountPercent) : null;
  const disc = applyDiscount(best, Number(q.discount));
  // Price raise (David 2026-12-09): the rep's % on every line. Discounts are measured from the price before it.
  const raisePct = Number(q.raisePercent ?? 0), raise = bestOption(q.options).raise, optRaise = raiseTotal(opt.lineItems);
  const raiseSteps = [5, 10, 15].filter((p) => p <= Number(maxRaise));
  const discOrig = offOriginal(best, best - disc.total, raise);
  // Discount + sign-today offer + GoodLeap dealer fee against the cap (David 2026-11-29: over it only warns the rep).
  const [plans, capPct] = await Promise.all([goodleapPlans(), getSetting("commissions.maxConcessionPercent")]);
  const offOff = Number(q.discount) + (q.incentiveAmount && q.incentiveStatus !== null ? Number(q.incentiveAmount) : 0);
  const offPct = offOriginal(best, Math.min(best, offOff), raise).percent;
  const conc = q.dealerFeePercent !== null ? concession(offPct, Number(q.dealerFeePercent), capPct) : null;
  const publicUrl = q.publicToken ? `/q/${q.publicToken}` : null;
  // 3D pergola designer (2026-12-03): a quote with a pergola can't go out until its design checklist is done.
  // Each option has its own designs (David 2026-12-15: a copied quote or Option B gets its own to change); this shows the option on screen.
  const [hasPergola, designPics] = await Promise.all([optionHasPergola(opt.id),
    db.quoteImage.findMany({ where: { quoteId: q.id, optionId: opt.id, OR: [{ source: { startsWith: "pergola3d" } }, { source: "bbq3d" }] }, select: { id: true, source: true }, orderBy: { createdAt: "desc" } })]);
  const optQs = `?option=${opt.id}`, manyOpts = q.options.length > 1, onOpt = manyOpts ? ` · ${opt.name}` : "";
  // an option can have more than one pergola (David 2026-12-05)
  const pergolaList = pergolasOf(opt.pergolaDesign);
  const pergolas = (pergolaList.length ? pergolaList : [null]).map((d, n) => {
    const checks = designChecklist(d);
    return { n, d, checks, left: checks.filter((c) => !c.done), pic: designPics.find((x) => x.source === pergolaImageSource(n)) ?? null };
  });
  const pergolaLocked = ["approved", "converted", "archived"].includes(q.status);
  // 3D BBQ island & fire pit builder (2026-12-03): same idea, shown once a design is started.
  const bbqPic = opt.bbqDesign ? designPics.find((x) => x.source === "bbq3d") ?? null : null;
  const bbqChecks = opt.bbqDesign ? await kitchenProducts(false).then((k) => bbqChecklist(cleanBbq(opt.bbqDesign), accessoryMap(k.accessories))) : [];
  const bbqLeft = bbqChecks.filter((c) => !c.done);
  // Present and Send stay blocked until every option's 3D design checklists are done (the training run waits on this too).
  const [pergolaBlock, bbqBlock] = await Promise.all([pergolaSendBlock(q.id), bbqSendBlock(q.id)]);
  const designsReady = !pergolaBlock && !bbqBlock;
  const thisOptReady = !((hasPergola || opt.pergolaDesign) && pergolas.some((p) => p.left.length)) && !bbqLeft.length;
  // The site drawing button for an option with no drawing yet (a blank new option, David 2026-12-15)
  const canDraw = edit && q.status === "draft" && !siteDrawing && !drawing && !drawingPdf && !q.arcsiteProjectId;

  return (
    <div className="space-y-4 max-w-6xl">
      <StartGate customerId={q.customerId} userId={session.user.id} tool="quote" />
      <div className="flex flex-wrap gap-3 justify-between items-start">
        <div>
          <p className="text-sm text-slate-500">Quote #{q.number} · <Link href={`/customers/${q.customerId}`} className="text-violet-700 hover:underline">{q.customer.displayName}</Link>
            {q.property && ` · ${[q.property.street1, q.property.city].filter(Boolean).join(", ")}`}
            {q.arcsiteProjectId && <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-medium text-sky-800">From ArcSite</span>}</p>
          <h1 className="text-2xl font-bold text-slate-900">{q.title ?? "Untitled quote"}</h1>
          {edit && !["converted", "archived"].includes(q.status) && (
            <AddressPicker kind="quote" id={q.id} value={q.propertyId} label="Job address" className="mt-2 max-w-md"
              options={q.customer.properties.map((p) => ({ id: p.id, label: addressOption(p) }))} />)}
          <p className="text-sm text-slate-500 mt-1">Status: <b>{q.status.replace("_", " ")}</b> · Created {date(q.createdAt)}{q.sentAt && ` · Sent ${date(q.sentAt)}`}{q.viewedAt && ` · Viewed ${date(q.viewedAt)}`}{q.expiresAt && ` · Expires ${date(q.expiresAt)}`}</p>
          {/* Out-of-town prices (David 2026-12-09): the extra is inside each line's price, so customers only see the price */}
          {!q.arcsiteProjectId && (q.outOfTown || townLines > 0 || (edit && !townLocked)) && (
            <form action={setOutOfTown} className={`mt-2 flex flex-wrap items-center gap-2 rounded-lg px-3 py-2 text-sm ${q.outOfTown ? "border border-orange-200 bg-orange-50 text-orange-900" : "text-slate-500"}`} data-testid="out-of-town">
              <input type="hidden" name="quoteId" value={q.id} /><input type="hidden" name="far" value={q.outOfTown ? "0" : "1"} />
              {q.outOfTown ? <span>🚚 <b>Out-of-town job.</b> {townLines ? `${townLines} item${townLines === 1 ? "" : "s"} include the out-of-town extra (+${usd(rates.sqft, 2)}/sq ft, +${usd(rates.linft, 2)}/ft unless the item sets its own).` : "No price book items on it go up yet."}</span>
                : <span>{q.outOfTown === false ? "In-town prices." : ""}</span>}
              {edit && !townLocked && <button className="rounded-md border border-current/30 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">{q.outOfTown ? "Use in-town prices" : "Use out-of-town prices"}</button>}
            </form>)}
          {/* Price raise (David 2026-12-09): team-only note so managers see a quote was raised; customers just see the prices */}
          {raisePct > 0 && <p className="mt-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900" data-testid="raise-banner">
            ⬆ <b>Prices raised {raisePct}%</b>{raise > 0 ? ` (+${usd(raise, 2)} on the quote total)` : ""}. Customers only see the higher prices. Discounts count from the price before the raise.</p>}
          {q.jobberUrl && <a href={q.jobberUrl} className="text-xs text-slate-500 underline" target="_blank">Open original in Jobber</a>}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          {publicUrl && <a href={publicUrl} target="_blank" className={`${btn} border border-slate-300`}>Customer view</a>}
          {edit && !["converted", "archived"].includes(q.status) && (
            <form action={presentQuote} data-tour="present" data-ready={designsReady ? 1 : 0}><input type="hidden" name="quoteId" value={q.id} />
              <button disabled={q.discountStatus === "pending"} className={`${btn} border border-violet-300 text-violet-800 disabled:opacity-40`}>▶ Present</button></form>)}
          {edit && !["converted", "archived"].includes(q.status) && (
            <form action={sendQuote}><input type="hidden" name="quoteId" value={q.id} />
              <button disabled={q.discountStatus === "pending"} className={`${btn} bg-violet-700 text-white disabled:opacity-40`}>{emailOn && q.customer.email ? (q.publicToken ? "Email again" : "Email to customer") : q.publicToken ? "Re-share link" : "Send to customer"}</button></form>)}
          {/* Send by text (David 2026-12-16): only from Ryze's GoHighLevel line, never the rep's phone */}
          {edit && !["converted", "archived"].includes(q.status) && q.discountStatus !== "pending" && (
            <QuoteTextButton quoteId={q.id} phone={q.customer.phone} ryzeLine={ryzeLine} optedOut={q.customer.textOptOut} name={q.customer.displayName}
              label={q.sentAt ? "Text again" : "Text to customer"} className={`${btn} border border-violet-300 bg-white text-violet-800`}
              defaultMessage={`Hi ${q.customer.firstName?.trim() || q.customer.displayName.split(/\s+/)[0]}, this is ${session.user.name?.split(/\s+/)[0] ?? "your rep"} with Ryze Outdoor Creations. Your proposal is ready. You can look over your options, pick colors and approve it here:`} />)}
          {/* Copy quote (David 2026-12-15): a new draft with every option, line and design copied, each design its own to change */}
          {can(perms, "quotes", "create") && !(q.contract && q.contract.status !== "void") && (
            <form action={copyQuote}><input type="hidden" name="quoteId" value={q.id} />
              <button className={`${btn} border border-slate-300`}>⧉ Copy quote</button></form>)}
          {canDeleteQuote(perms, q) && (
            <details className="confirm-pop">
              <summary className={`${btn} cursor-pointer border border-red-200 text-red-700`}>🗑 Delete</summary>
              <form action={deleteQuote} className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                <input type="hidden" name="quoteId" value={q.id} />
                {q.contract && q.contract.status !== "void" ? <>
                  <p className="font-medium text-slate-900">Void the contract first</p>
                  <p className="mt-1 text-slate-500">Contract #{q.contract.number} was made from this quote. Open it and use &quot;Void this contract&quot; at the bottom, then come back to delete the quote.</p>
                  <Link href={`/contracts/${q.contract.id}`} className={`${btn} mt-3 block w-full border border-slate-300 text-center`}>Open contract #{q.contract.number}</Link>
                </> : <>
                  <p className="font-medium text-slate-900">Delete quote #{q.number}?</p>
                  <p className="mt-1 text-slate-500">All its options and line items go with it{q.contract ? `, along with voided contract #${q.contract.number}, its invoice and any payments recorded on it` : ""}. This can&apos;t be undone.</p>
                  <button className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, delete this quote</button>
                </>}
              </form>
            </details>
          )}
        </div>
      </div>
      {sendok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">{sendok.startsWith("Texted") ? "💬" : "✉️"} {sendok}</p>}
      {senderror && <p className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-sm text-amber-900">{senderror}{publicUrl && <> Link: <span className="font-mono break-all select-all">{`${siteUrl()}${publicUrl}`}</span></>}</p>}
      {delerror && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{delerror}</p>}

      {q.contract ? (
        <div className="rounded-md bg-slate-50 border border-slate-200 px-4 py-3 text-sm flex flex-wrap gap-3 items-center justify-between">
          <span>{q.contract.status === "void" ? `Contract #${q.contract.number} was voided. Copy this quote to start again, or delete it.` : `Contract #${q.contract.number} (${q.contract.status}) was made from this quote.`}</span>
          <span className="flex gap-2">
            <Link href={`/contracts/${q.contract.id}`} className={`${btn} border border-slate-300`}>Open contract</Link>
            {q.contract.status === "void" && can(perms, "quotes", "create") && <form action={copyQuote}><input type="hidden" name="quoteId" value={q.id} />
              <button className={`${btn} bg-violet-700 text-white`}>Copy to a new quote</button></form>}
          </span>
        </div>
      ) : ["approved", "converted"].includes(q.status) && q.approvedOptionId && can(perms, "contracts", "create") && (
        <form action={createContract} className="rounded-md bg-green-50 border border-green-200 px-4 py-3 text-sm flex flex-wrap gap-3 items-end">
          <input type="hidden" name="quoteId" value={q.id} />
          <p className="basis-full text-green-900">The customer approved this quote{q.approvedByName ? ` (${q.approvedByName})` : ""}. Next, make the contract for them to sign.</p>
          <label className="text-xs text-slate-600">Payment<select name="paymentMethod" className={`${input} block`}><option value="cash">Card, check or bank transfer</option><option value="financing">GoodLeap financing</option></select></label>
          <label className="text-xs text-slate-600">Deposit (blank = the default for the payment type)<input name="depositAmount" placeholder="Default" className={`${input} block w-32`} /></label>
          <button className={`${btn} bg-green-700 text-white`}>Create contract</button>
        </form>
      )}

      {q.discountStatus === "pending" && (
        <div className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900 flex flex-wrap gap-3 items-center justify-between">
          <span>Discount of {usd(q.discount, 2)} ({(raise ? discOrig.percent : disc.percent).toFixed(1)}%{raise ? " below the price before the raise" : ""}) is {tierLabel(discountTier(raise ? discOrig.percent : disc.percent, discountLimit), discountLimit) || "waiting for approval"} before sending.</span>
          {canApproveDiscount({ percent: raise ? discOrig.percent : disc.percent, limit: discountLimit, canApprove: approver, role: session.user.role }) && approver && <form action={approveDiscount} className="flex gap-2"><input type="hidden" name="quoteId" value={q.id} />
            <button name="decision" value="approve" className={`${btn} bg-green-700 text-white`}>Approve</button>
            <button name="decision" value="reject" className={`${btn} border border-amber-400`}>Reject</button></form>}
        </div>
      )}

      {/* Description of work (David 2026-12-09): one box the homeowner (proposal + contract) and the crew (work order) both read */}
      {(() => {
        const open = edit && !WORK_DESC_LOCKED.includes(q.status);
        if (!open && !q.workDescription) return null;
        return (
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2" data-testid="work-description">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="font-semibold text-slate-900">📝 Description of work</h2>
              <p className="text-xs text-slate-500">The homeowner sees this on the proposal and contract. The crew sees it on the work order.</p>
            </div>
            {open ? (
              <form action={setWorkDescription} key={q.workDescription ?? ""} className="space-y-2">
                <input type="hidden" name="quoteId" value={q.id} />
                <textarea name="workDescription" defaultValue={q.workDescription ?? ""} rows={5} maxLength={5000}
                  placeholder={"Describe the job in plain words, for example:\n• Remove existing grass in the backyard and haul it away\n• Install pavers on the back patio, extend 4 ft toward the pool\n• Keep the existing sprinkler line along the fence"}
                  className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base sm:text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200" />
                <div className="flex justify-end"><button className={`${btn} bg-violet-700 text-white`}>Save description</button></div>
              </form>
            ) : <p className="whitespace-pre-wrap text-sm text-slate-700">{q.workDescription}</p>}
          </section>
        );
      })()}

      <nav className="flex flex-wrap gap-2 items-center border-b border-slate-200">
        {q.options.map((o) => {
          const ot = optionTotals(o.lineItems);
          return <Link key={o.id} href={`?option=${o.id}`} className={`px-3 py-2 text-sm border-b-2 -mb-px ${o.id === opt.id ? "border-violet-700 text-violet-800 font-semibold" : "border-transparent text-slate-600"}`}>
            {o.name} <span className="text-slate-400 tabular-nums">{usd(ot.price)}</span>{q.approvedOptionId === o.id && " ✓"}</Link>;
        })}
        {edit && <>
          <form action={addOption}><input type="hidden" name="quoteId" value={q.id} /><button className="px-3 py-2 text-sm text-violet-700">+ New option</button></form>
          <form action={addOption}><input type="hidden" name="quoteId" value={q.id} /><input type="hidden" name="copyFrom" value={opt.id} /><button className="px-3 py-2 text-sm text-violet-700">Duplicate {opt.name}</button></form>
        </>}
      </nav>

      {!thisOptReady || designsReady ? null : <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{pergolaBlock ?? bbqBlock}</p>}
      {(hasPergola || !!opt.pergolaDesign) && <div className="space-y-2">{pergolas.map(({ n, d, checks, left, pic }) => {
        const href = `/quotes/${q.id}/pergola${optQs}${n ? `&n=${n + 1}` : ""}`, many = pergolas.length > 1;
        return (
        <section key={n} data-tour={left.length ? "design-todo" : undefined} className={`rounded-xl border p-4 ${left.length ? "border-amber-300 bg-amber-50" : "border-green-200 bg-green-50"}`}>
          <div className="flex flex-wrap items-center gap-4">
            {pic && <Link href={href} className="shrink-0"><img src={`/quotes/${q.id}/image/${pic.id}`} alt={`3D pergola design${many ? ` ${n + 1}` : ""}`} className="h-24 w-40 rounded-lg border border-white object-cover shadow-sm" /></Link>}
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-slate-900">🏗️ Pergola{many ? ` ${n + 1}` : ""} design{onOpt} {left.length ? <span className="text-sm font-medium text-amber-900">· {checks.length - left.length} of {checks.length} done</span> : <span className="text-sm font-medium text-green-800">· complete ✓</span>}</h2>
              <p className="text-sm text-slate-700">{left.length
                ? <>Build it in 3D with the client. Still needed before this quote can be sent or presented: <b>{left.map((c) => c.label.replace(/ \(.*\)$/, "").toLowerCase()).join(", ")}</b>.</>
                : checks.filter((c) => c.value).map((c) => PERGOLA_PREFIX[c.key] ? `${PERGOLA_PREFIX[c.key]}: ${c.value}` : c.value).join(" · ")}</p>
            </div>
            <Link href={href} data-tour={n === 0 ? "pergola-designer" : undefined} className={`${btn} min-h-11 grid place-items-center ${left.length ? "bg-violet-700 text-white" : "border border-violet-300 bg-white text-violet-800"}`}>
              {d ? (edit && !pergolaLocked ? "Open 3D designer" : "View 3D design") : "Start 3D design"}</Link>
            {n === 0 && !!opt.pergolaDesign && <Link href={`/quotes/${q.id}/pergola/plan${optQs}`} className={`${btn} min-h-11 grid place-items-center border border-violet-300 bg-white text-violet-800`}>📐 Installer plan</Link>}
            {!!d && edit && !pergolaLocked && (
              <details className="confirm-pop">
                <summary className={`${btn} min-h-11 grid cursor-pointer place-items-center border border-red-200 bg-white text-red-700`}>{many ? "Remove" : "Remove design"}</summary>
                <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                  <p className="font-medium text-slate-900">Take {many ? `pergola ${n + 1}` : "the pergola design"} off {manyOpts ? opt.name : "this quote"}?</p>
                  <p className="mt-1 text-slate-500">Its design, picture and quote lines go.{many ? " The other pergolas stay." : " Everything else on the quote stays."}</p>
                  <form action={async () => { "use server"; await removePergolaDesign(q.id, opt.id, n); }}><button className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, remove it</button></form>
                </div>
              </details>)}
          </div>
        </section>); })}
        {edit && !pergolaLocked && !!opt.pergolaDesign && pergolas.length < MAX_PERGOLAS && (
          <Link href={`/quotes/${q.id}/pergola${optQs}&n=${pergolas.length + 1}`} className="block rounded-xl border border-dashed border-violet-300 bg-white px-4 py-3 text-sm font-semibold text-violet-700">＋ Another pergola</Link>)}
      </div>}

      {!!opt.bbqDesign && (
        <section data-tour={bbqLeft.length ? "design-todo" : undefined} className={`rounded-xl border p-4 ${bbqLeft.length ? "border-amber-300 bg-amber-50" : "border-green-200 bg-green-50"}`}>
          <div className="flex flex-wrap items-center gap-4">
            {bbqPic && <Link href={`/quotes/${q.id}/bbq${optQs}`} className="shrink-0"><img src={`/quotes/${q.id}/image/${bbqPic.id}`} alt="3D BBQ island design" className="h-24 w-40 rounded-lg border border-white object-cover shadow-sm" /></Link>}
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-slate-900">🍖 BBQ island &amp; fire pit design{onOpt} {bbqLeft.length ? <span className="text-sm font-medium text-amber-900">· {bbqChecks.length - bbqLeft.length} of {bbqChecks.length} done</span> : <span className="text-sm font-medium text-green-800">· complete ✓</span>}</h2>
              <p className="text-sm text-slate-700">{bbqLeft.length
                ? <>Still needed before this quote can be sent or presented: <b>{bbqLeft.map((c) => c.label.toLowerCase()).join(", ")}</b>.</>
                : bbqChecks.filter((c) => c.value).map((c) => c.value).join(" · ")}</p>
            </div>
            <Link href={`/quotes/${q.id}/bbq${optQs}`} className={`${btn} min-h-11 grid place-items-center ${bbqLeft.length ? "bg-violet-700 text-white" : "border border-violet-300 bg-white text-violet-800"}`}>
              {edit && !["approved", "converted", "archived"].includes(q.status) ? "Open 3D builder" : "View 3D design"}</Link>
            {!bbqLeft.length && <Link href={`/quotes/${q.id}/bbq/build${optQs}`} className={`${btn} min-h-11 grid place-items-center border border-violet-300 bg-white text-violet-800`}>📐 Builder drawing</Link>}
            {edit && !["approved", "converted", "archived"].includes(q.status) && (
              <details className="confirm-pop">
                <summary className={`${btn} min-h-11 grid cursor-pointer place-items-center border border-red-200 bg-white text-red-700`}>Remove design</summary>
                <div className="confirm-pop-panel rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                  <p className="font-medium text-slate-900">Take the BBQ island / fire pit design off {manyOpts ? opt.name : "this quote"}?</p>
                  <p className="mt-1 text-slate-500">Its islands, fire pits, picture and quote lines all go. Everything else on the quote stays, and you can send it.</p>
                  <form action={async () => { "use server"; await removeBbqDesign(q.id, opt.id); }}><button className={`${btn} mt-3 w-full bg-red-600 text-white`}>Yes, remove it</button></form>
                </div>
              </details>)}
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 min-w-0">
          {edit && (
            <div className="flex flex-wrap gap-2 items-center">
              <form action={renameOption} className="flex min-w-0 flex-1 gap-2"><input type="hidden" name="optionId" value={opt.id} />
                <input name="name" defaultValue={opt.name} className={`${input} min-w-0 flex-1`} aria-label="Option name" /><button className={`${btn} border border-slate-300`}>Rename</button></form>
              {q.options.length > 1 && <form action={deleteOption}><input type="hidden" name="optionId" value={opt.id} /><button className={`${btn} text-red-600`}>Delete option</button></form>}
            </div>
          )}
          {drawing ? (
            <a href={`/quotes/${q.id}/image/${drawing.id}`} target="_blank" rel="noreferrer" className="block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/quotes/${q.id}/image/${drawing.id}`} alt={`Drawing for ${opt.name}`} className="max-h-96 w-full rounded-lg border border-slate-200 bg-white object-contain" />
              <span className="mt-1 block text-xs text-slate-500">{drawing.source?.startsWith("sitemap:") ? "Site drawing" : "ArcSite drawing"} · tap to open full size</span></a>
          ) : drawingPdf ? (
            <iframe src={`/quotes/${q.id}/image/${drawingPdf.id}`} title={`ArcSite drawing for ${opt.name}`} className="h-96 w-full rounded-lg border border-slate-200 bg-white" />
          ) : q.arcsiteProjectId ? <p className="text-xs text-slate-500">No drawing picture yet. Tap Pull latest design on the customer page (Details, then ArcSite). If it still doesn&apos;t show, open the drawing in ArcSite and tap Upload/Sync so ArcSite makes its picture.</p> : null}
          {siteDrawing && <Link href={`/drawings/${siteDrawing.id}`} className="inline-block rounded-lg border border-violet-300 px-4 py-2 text-sm font-medium text-violet-800">✏️ Edit drawing &quot;{siteDrawing.name}&quot;</Link>}
          {drawingPdf && <a href={`/quotes/${q.id}/image/${drawingPdf.id}`} target="_blank" rel="noreferrer" className="inline-block text-sm font-medium text-violet-700 underline">Open the drawing PDF</a>}
          <datalist id={`groups-${opt.id}`}>{[...new Set(opt.lineItems.map((l) => l.choiceGroup).filter(Boolean))].map((g) => <option key={g} value={g!} />)}</datalist>
          <ul className="space-y-3">
            {opt.lineItems.map((l) => {
              const qty = Number(l.quantity), price = qty * Number(l.unitPrice), cost = qty * Number(l.unitCost);
              const margin = price > 0 ? Math.round(((price - cost) / price) * 1000) / 10 : 0;
              return (
                <li key={l.id} className={`rounded-xl border p-3 sm:p-4 ${l.choiceGroup ? "border-violet-200 bg-violet-50/40" : "border-slate-200"}`}>
                  {/* The key changes when the saved values do, so the boxes always show what was saved (not what was typed before). */}
                  <form key={[l.name, qty, Number(l.unitPrice), Number(l.unitCost), l.choiceGroup, l.isOptional].join("|")} action={updateLine} className="space-y-3">
                    <input type="hidden" name="lineId" value={l.id} />
                    <div className="flex items-start gap-3">
                      <label className="block min-w-0 flex-1">
                        <span className="mb-1 block text-xs font-medium text-slate-500">Item</span>
                        <input name="name" defaultValue={l.name} disabled={!edit} className={`${field} font-medium`} />
                      </label>
                      <div className="shrink-0 pt-5 text-right">
                        <div className="text-lg font-semibold tabular-nums text-slate-900">{usd(price, 2)}</div>
                        {costs && price > 0 && <div className={`text-xs font-medium ${cost === 0 ? "text-amber-700" : margin < minMargin ? "text-red-600" : "text-green-700"}`}>
                          {cost === 0 ? "no cost entered" : `${margin}% margin`}</div>}
                      </div>
                    </div>
                    {l.townUp && Number(l.townUp) > 0 && <p className="text-xs font-medium text-orange-800" data-testid="town-note">🚚 Out of town: +{usd(Number(l.townUp), 2)} {l.unit === "EACH" ? "each" : `per ${UNIT[l.unit]}`} is in this price. The customer just sees the price.</p>}
                    {l.raiseUp && Number(l.raiseUp) > 0 && <p className="text-xs font-medium text-sky-800" data-testid="raise-note">⬆ Price raise: +{usd(Number(l.raiseUp), 2)} {l.unit === "EACH" ? "each" : `per ${UNIT[l.unit]}`} is in this price (customer pays {usd(Number(l.unitPrice), 2)}). The box shows the price before the raise.</p>}
                    {l.qtyNote && <p className="text-xs text-slate-500">Customer sees the quantity as <b>{l.qtyNote}</b> (billed as 1 × the ArcSite line total). Changing the quantity replaces it.</p>}
                    <div className={`grid grid-cols-2 gap-3 ${costs ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
                      <Num label="Quantity" name="quantity" value={qty} suffix={UNIT[l.unit]} disabled={!edit} />
                      <Num label={l.raiseUp && Number(l.raiseUp) > 0 ? `Price per ${UNIT[l.unit]} before raise` : `Price per ${UNIT[l.unit]}`} name="unitPrice" value={Math.round((Number(l.unitPrice) - Number(l.raiseUp ?? 0)) * 100) / 100} prefix="$" disabled={!edit} />
                      {costs && <Num label={`Cost per ${UNIT[l.unit]}`} name="unitCost" value={Number(l.unitCost)} prefix="$" disabled={!edit || !approver} />}
                      <label className="block min-w-0">
                        <span className="mb-1 block text-xs font-medium text-slate-500">Choice group</span>
                        <input name="choiceGroup" defaultValue={l.choiceGroup ?? ""} disabled={!edit} list={`groups-${opt.id}`} placeholder="None"
                          title="Lines with the same choice group are alternatives the customer picks between (e.g. Turf type). Leave one not optional as the default."
                          className={`${field} ${l.choiceGroup ? "border-violet-300 bg-violet-50" : ""}`} />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
                        <input type="checkbox" name="isOptional" defaultChecked={l.isOptional} disabled={!edit} className="h-5 w-5 accent-violet-700" />
                        {l.choiceGroup ? "Not the default pick" : "Optional add-on"}</label>
                      {edit && <div className="ml-auto flex gap-2">
                        <button className={`${btn} bg-violet-700 text-white`}>Save</button>
                        <button formAction={deleteLine} formNoValidate className={`${btn} border border-red-200 text-red-700`}>Remove</button>
                      </div>}
                    </div>
                  </form>
                  {(sels.get(l.id) ?? []).map((s) => (
                    <form key={s.groupId} action={setLineSelection} className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-sm">
                      <input type="hidden" name="lineId" value={l.id} /><input type="hidden" name="groupId" value={s.groupId} />
                      <span className="text-slate-500">{s.groupName}:</span>
                      <select name="optionId" defaultValue={s.pickedId ?? ""} disabled={!edit} className={`${input} ${s.pickedId ? "" : "border-amber-300 bg-amber-50"}`}>
                        <option value="">Customer chooses</option>{s.options.map((o) => <option key={o.id} value={o.id}>{o.name}{o.unitDiff ? ` (+$${o.unitDiff.toFixed(2)}/unit)` : ""}</option>)}</select>
                      {edit && <button className={`${btn} border border-slate-300`}>Set</button>}
                      {edit && <button name="drop" value="1" className={`${btn} text-slate-500 hover:text-red-600`} title="Stop offering this pick on this line">Remove pick</button>}
                    </form>
                  ))}
                  {edit && lookGroups.some((g) => !(sels.get(l.id) ?? []).some((s) => s.groupId === g.id)) && (
                    <form action={setLineSelection} className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                      <input type="hidden" name="lineId" value={l.id} /><input type="hidden" name="groupId" value="" /><input type="hidden" name="add" value="1" />
                      <select name="addGroupId" required className={`${input} text-slate-500`} defaultValue="">
                        <option value="" disabled>+ Let the customer pick…</option>{lookGroups.filter((g) => !(sels.get(l.id) ?? []).some((s) => s.groupId === g.id)).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
                      <button className={`${btn} border border-slate-300`}>Add</button>
                    </form>
                  )}
                </li>
              );
            })}
            {!opt.lineItems.length && <li className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-slate-500">{q.jobberId
              ? <>This quote came from Jobber&apos;s export file, which only has the total. Run <a href="/settings/jobber" className="font-medium text-violet-700 underline">Settings › Jobber migration</a> to bring in its line items.</>
              : "No items yet. Add one from the price book below."}</li>}
          </ul>
          <p className="text-xs text-slate-500">Tip: give two or more lines the same <b>choice group</b> (e.g. &quot;Turf type&quot;) and the customer picks one on their proposal. Tick &quot;Not the default pick&quot; on the ones that shouldn&apos;t be pre-selected.</p>
          {edit && (
            <div data-tour="add-item" className="rounded-xl bg-slate-50 p-3 sm:p-4 space-y-4">
              <h3 className="font-semibold text-slate-900">Add an item</h3>
              <form action={addLine} className="grid grid-cols-2 gap-3 md:grid-cols-[1fr_10rem_auto_auto] md:items-end">
                <input type="hidden" name="optionId" value={opt.id} />
                <label className="col-span-2 block min-w-0 md:col-span-1">
                  <span className="mb-1 block text-xs font-medium text-slate-500">From the price book</span>
                  <select name="productId" required className={field} defaultValue="">
                    <option value="" disabled>Pick an item…</option>
                    {products.map((p) => <option key={p.id} value={p.id}>{p.name} — {usd(p.price, 2)}/{UNIT[p.unit]}</option>)}
                  </select>
                </label>
                <Num label="Quantity" name="quantity" placeholder="1" />
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700">
                  <input type="checkbox" name="isOptional" className="h-5 w-5 accent-violet-700" /> Optional</label>
                <button className={`${btn} col-span-2 bg-slate-900 py-2.5 text-white md:col-span-1`}>Add item</button>
              </form>
              <details className="border-t border-slate-200 pt-3">
                <summary className="cursor-pointer py-1 text-sm font-medium text-violet-700">Or add a custom item</summary>
                <form action={addLine} className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4 md:items-end">
                  <input type="hidden" name="optionId" value={opt.id} />
                  <label className="col-span-2 block md:col-span-4">
                    <span className="mb-1 block text-xs font-medium text-slate-500">Description</span>
                    <input name="name" placeholder="e.g. Haul away old grass" required className={field} />
                  </label>
                  <Num label="Quantity" name="quantity" placeholder="1" />
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-500">Unit</span>
                    <select name="unit" className={field}>{Object.entries(UNIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  </label>
                  <Num label="Price per unit" name="unitPrice" prefix="$" required />
                  {costs ? <Num label="Cost per unit" name="unitCost" prefix="$" /> : <span className="hidden md:block" />}
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700">
                    <input type="checkbox" name="isOptional" className="h-5 w-5 accent-violet-700" /> Optional</label>
                  <button className={`${btn} bg-slate-900 py-2.5 text-white md:col-start-4`}>Add item</button>
                </form>
              </details>
            </div>
          )}
        </section>

        <aside className="space-y-4">
          {(!hasPergola && !opt.pergolaDesign && edit || !opt.bbqDesign && edit && !pergolaLocked || canDraw) && manyOpts && <p className="px-1 text-xs font-medium text-slate-500">Designs for {opt.name}</p>}
          {canDraw && <form action={createDrawing}><input type="hidden" name="customerId" value={q.customerId} /><input type="hidden" name="quoteId" value={q.id} /><input type="hidden" name="optionId" value={opt.id} />
            {q.propertyId && <input type="hidden" name="propertyId" value={q.propertyId} />}<input type="hidden" name="name" value={opt.name} />
            <button className="block w-full rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-left text-sm font-medium text-violet-700">✏️ Site drawing{manyOpts ? ` for ${opt.name}` : ""}</button></form>}
          {!hasPergola && !opt.pergolaDesign && edit && <Link href={`/quotes/${q.id}/pergola${optQs}`} data-tour="pergola-designer" className="block rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3 text-sm font-medium text-violet-700">🏗️ 3D pergola designer</Link>}
          {!opt.bbqDesign && edit && !pergolaLocked && <div className="grid grid-cols-2 gap-2">
            <Link href={`/quotes/${q.id}/bbq${optQs}`} className="block rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3 text-sm font-medium text-violet-700">🍖 3D BBQ island builder</Link>
            <Link href={`/quotes/${q.id}/bbq${optQs}&start=firepit`} className="block rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3 text-sm font-medium text-violet-700">🔥 3D fire pit builder</Link></div>}
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-1.5">
            <h2 className="font-semibold text-slate-900 mb-2">{opt.name}</h2>
            <div className="flex justify-between"><span>Price</span><span className="tabular-nums">{usd(t.price, 2)}</span></div>
            {optRaise > 0 && <div className="flex justify-between text-sky-800"><span>Includes price raise ({raisePct}%)</span><span className="tabular-nums">+{usd(optRaise, 2)}</span></div>}
            {tAll.price !== t.price && <div className="flex justify-between text-slate-500"><span>With all add-ons</span><span className="tabular-nums">{usd(tAll.price, 2)}</span></div>}
            {costs && <>
              <div className="flex justify-between text-slate-600"><span>Cost</span><span className="tabular-nums">{usd(t.cost, 2)}</span></div>
              <div className="flex justify-between font-medium"><span>Profit</span><span className="tabular-nums">{usd(t.profit, 2)}</span></div>
              <div className={`flex justify-between font-medium ${t.price && t.margin < minMargin ? "text-red-600" : "text-green-700"}`}><span>Margin</span><span>{t.margin}%</span></div>
              {t.price > 0 && t.margin < minMargin && <p className="text-xs text-red-600">Below the {minMargin}% target margin.</p>}
              {t.price > 0 && t.cost === 0 && <p className="text-xs text-amber-700">No costs entered, so margin isn&apos;t real yet.</p>}
            </>}
          </div>
          {(raisePct > 0 || (Number(maxRaise) > 0 && edit && !townLocked)) && (
            <div id="price-raise" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2" data-testid="price-raise">
              <h2 className="font-semibold text-slate-900">Price raise</h2>
              <p className="text-xs text-slate-500">Raise every price on this quote. Customers only see the higher prices. You earn commission on the raised price, and discounting it back down doesn&apos;t count toward the {capPct}% limit.</p>
              {edit && !townLocked ? (<>
                <div className="flex flex-wrap gap-2">
                  {[0, ...raiseSteps].map((p) => (
                    <form key={p} action={setRaise}><input type="hidden" name="quoteId" value={q.id} /><input type="hidden" name="percent" value={p} />
                      <button className={`min-h-11 min-w-14 rounded-lg border px-3 text-sm font-semibold ${raisePct === p ? "border-sky-600 bg-sky-600 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{p ? `+${p}%` : "None"}</button></form>))}
                </div>
                <form action={setRaise} className="flex items-center gap-2">
                  <input type="hidden" name="quoteId" value={q.id} />
                  <input name="percent" type="number" inputMode="decimal" min={0} max={Number(maxRaise)} step="0.5" defaultValue={raiseSteps.includes(raisePct) || !raisePct ? "" : raisePct} placeholder="Other %" className={`${input} w-28`} />
                  <button className={`${btn} border border-slate-300`}>Apply</button>
                  <span className="text-xs text-slate-500">Up to {Number(maxRaise)}%</span>
                </form>
              </>) : <p>{raisePct ? `+${raisePct}%` : "None"}</p>}
              {raise > 0 && <p className="text-xs text-sky-800">Before the raise: {usd(best - raise, 2)}. Raised: {usd(best, 2)} (+{usd(raise, 2)}).</p>}
            </div>)}
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2">
            <h2 className="font-semibold text-slate-900">Discount</h2>
            {edit ? (
              <form action={setDiscount} data-tour="discount" className="flex gap-2">
                <input type="hidden" name="quoteId" value={q.id} />
                {/* key: a new saved value or $/% choice resets the box (the form isn't remounted after the save) */}
                <input key={`d-${String(q.discount)}-${String(q.discountPercent)}`} name="discount" type="number" step="0.01" defaultValue={discPct != null ? discPct : Number(q.discount) || ""} placeholder="0" className={`${input} w-24`} data-testid="discount-value" />
                <select key={`m-${discPct != null}`} name="mode" defaultValue={discPct != null ? "percent" : "amount"} className={input} data-testid="discount-mode"><option value="amount">$</option><option value="percent">%</option></select>
                <button className={`${btn} border border-slate-300`}>Apply</button>
              </form>
            ) : <p>{discPct != null ? `${discPct}% (${usd(q.discount, 2)})` : usd(q.discount, 2)}</p>}
            {edit && discPct != null && Number(q.discount) > 0 && <p className="text-xs text-slate-500" data-testid="discount-dollars">{discPct}% = {usd(q.discount, 2)} off. Stays {discPct}% if the price changes.</p>}
            <p className="text-xs text-slate-500">Over {discountLimit}%{raise > 0 ? " below the price before the raise" : ""} needs manager approval; over {OWNER_TIER_PERCENT}% needs David or a Super Admin.</p>
            {raise > 0 && Number(q.discount) > 0 && <p className="text-xs text-sky-800">{discOrig.off > 0 ? `${usd(discOrig.off, 2)} (${discOrig.percent}%) below the price before the raise.` : "Still at or above the price before the raise, so this discount doesn't count toward your limit."}</p>}
            <div className="flex justify-between font-semibold pt-2 border-t border-slate-100"><span>Quote total</span><span className="tabular-nums">{usd(q.total, 2)}</span></div>
          </div>
          <div id="goodleap-plan" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2">
            <h2 className="font-semibold text-slate-900">GoodLeap plan</h2>
            <p className="text-xs text-slate-500">If they&apos;re financing, pick the plan they&apos;ll likely take. Only Ryze sees this; it checks your discount plus GoodLeap&apos;s fee against the {capPct}% limit.</p>
            {edit ? (
              <form action={setGoodleapPlan} className="space-y-2">
                <input type="hidden" name="quoteId" value={q.id} />
                <select name="plan" defaultValue={q.goodleapPlan ?? ""} className={`${input} w-full`}>
                  <option value="">Not financing / not picked</option>
                  {q.goodleapPlan && !plans.some((p) => p.name === q.goodleapPlan) && <option value={q.goodleapPlan}>{q.goodleapPlan}</option>}
                  {plans.map((p) => <option key={p.name} value={p.name}>{p.name} · fee {p.fee}%</option>)}
                </select>
                <button className={`${btn} border border-slate-300`}>Save plan</button>
              </form>
            ) : <p>{q.goodleapPlan ?? "Not picked"}</p>}
            {conc && (
              <p className={`rounded px-2 py-1.5 text-xs ${conc.overPct > 0 ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"}`}>
                Discount {offPct}% + GoodLeap fee {Number(q.dealerFeePercent)}% = {conc.totalPct}%.{" "}
                {conc.overPct > 0 ? `That's ${conc.overPct}% over the ${capPct}% limit, about ${usd((conc.overPct / 100) * (best - raise), 2)}, which can come off your commission. Lower the discount or pick a lower-fee plan.` : `Within the ${capPct}% limit.`}
              </p>
            )}
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-2">
            <h2 className="font-semibold text-slate-900">Sign-today offer</h2>
            {q.incentiveAmount && q.incentiveExpiresAt ? (<>
              <p><b>{usd(q.incentiveAmount, 2)} off</b> · {q.incentiveLabel}</p>
              <p className={`text-xs ${incentiveLive ? "text-slate-500" : "text-red-600"}`}>{q.incentiveStatus === "used" ? "Used: the customer signed in time." : incentiveLive ? `Ends ${ends(q.incentiveExpiresAt)}` : "Ended"}</p>
              {q.incentiveStatus === "pending" && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Waiting for manager approval. The customer won&apos;t see it until it&apos;s approved.</p>}
              {q.incentiveStatus === "pending" && approver && canApproveDiscount({ percent: offOriginal(best, Math.min(best, Number(q.discount) + Number(q.incentiveAmount ?? 0)), raise).percent, limit: discountLimit, canApprove: approver, role: session.user.role }) && <form action={approveIncentive} className="flex gap-2"><input type="hidden" name="quoteId" value={q.id} />
                <button name="decision" value="approve" className={`${btn} bg-green-700 text-white`}>Approve</button><button name="decision" value="reject" className={`${btn} border border-slate-300`}>Reject</button></form>}
              {edit && q.incentiveStatus !== "used" && <form action={setIncentive}><input type="hidden" name="quoteId" value={q.id} /><button name="clear" value="1" className="text-xs text-red-700 underline">Remove offer</button></form>}
            </>) : edit ? (
              <form action={setIncentive} className="space-y-2">
                <input type="hidden" name="quoteId" value={q.id} />
                <p className="text-xs text-slate-500">An extra amount off if they sign before it ends. The proposal shows a countdown.</p>
                <div className="flex gap-2"><input name="amount" type="number" step="1" placeholder="$ off" required className={`${input} w-24`} />
                  <select name="ends" className={input}><option value="today">Ends tonight</option><option value="48">48 hours</option><option value="168">7 days</option></select></div>
                <input name="label" placeholder="Sign today and save" className={`${input} w-full`} />
                <button className={`${btn} border border-slate-300`}>Add offer</button>
              </form>
            ) : <p className="text-slate-500">None</p>}
          </div>
          <div id="yard-photos" className="scroll-mt-20 bg-white rounded-xl border border-slate-200 p-4 text-sm space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-semibold text-slate-900">Yard photos</h2>
              <span className="text-xs text-slate-500">Optional</span>
            </div>
            {yardPhotos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {yardPhotos.map((y, i) => (
                  <div key={y.id} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/quotes/${q.id}/image/${y.id}`} alt={`Yard photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                    {edit && <form action={uploadYardPhoto} className="absolute right-1 top-1"><input type="hidden" name="quoteId" value={q.id} /><input type="hidden" name="removeId" value={y.id} />
                      <button aria-label="Remove photo" className="grid h-7 w-7 place-items-center rounded-full bg-black/60 text-xs text-white">✕</button></form>}
                  </div>))}
              </div>)}
            {edit && <form action={uploadYardPhoto} className="space-y-2"><input type="hidden" name="quoteId" value={q.id} />
              <p className="text-xs text-slate-500">Optional. The first photo shows on the proposal next to the design as a before and after. Photos for the job go on the customer&apos;s Photos tab, and the install can&apos;t be scheduled until there are at least a few.</p>
              <input name="photo" type="file" accept="image/*" multiple required className="block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-violet-50 file:px-3 file:py-2 file:font-medium file:text-violet-800" />
              <button className={`${btn} w-full bg-slate-900 text-white`}>Upload photos</button></form>}
          </div>
          {finok && <p className="rounded-md bg-green-50 border border-green-200 px-3 py-2 text-sm text-green-900">{finok}</p>}
          {finerror && <p className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">{finerror}</p>}
          <Suspense fallback={null}><PaymentOptions quoteId={q.id} amount={Number(q.total)} email={q.customer.email}
            canSend={can(perms, "financials", "create") || can(perms, "financials", "edit")} /></Suspense>
        </aside>
      </div>
    </div>
  );
}
