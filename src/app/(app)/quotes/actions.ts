"use server";
import { alertDiscountNeedsApproval, alertIncentiveNeedsApproval, alertQuoteDecision } from "@/lib/approval-alerts";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type PricingUnit } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer, ownLine, ownOption, ownQuote } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { can, canDeleteQuote } from "@/lib/permissions";
import { getSetting } from "@/lib/settings";
import { applyTownPricing, ensureOps, lineTownUp, quoteIsFar, townRates } from "@/lib/out-of-town";
import { OPS_ITEM } from "@/lib/site-drawing";
import { ensureBbqDelivery } from "@/lib/bbq-delivery";
import { applyRaise, RAISE_LOCKED, skipsRaise } from "@/lib/price-raise";
import { pergolaSendBlock } from "@/lib/pergola";
import { WORK_DESC_LOCKED } from "@/lib/work-description";
import { bbqSendBlock } from "@/lib/bbq";
import { createDraftQuote } from "@/lib/quote-create";
import { copyOptionDrawings, copyOptionPics } from "@/lib/option-designs";
import { OWNER_TIER_PERCENT, canApproveDiscount, discountTier, isOwnerTier } from "@/lib/discount-ladder";
import { optionTotals, applyDiscount, bestOption, offOriginal, raiseFor, discountFromPercent } from "@/lib/quote-math";
import { advanceDeal } from "@/lib/sales-flow";
import { markRanFromQuote } from "@/lib/leads";
import { emailCustomer, siteUrl as site } from "@/lib/email";
import { applyPick, offerGroup, removeGroup } from "@/lib/selections";
import { sendCustomerText } from "@/lib/customer-texts";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(str(f, k).replace(/[$,]/g, "")) || 0;
const OPTION_NAMES = ["Option A", "Option B", "Option C", "Option D", "Option E"];

/** Recompute the stored quote total: the largest option (required items) minus the discount. */
export async function recalc(quoteId: string) {
  // a BBQ island on the quote brings its delivery fee; no island, no fee (src/lib/bbq-delivery.ts)
  await ensureBbqDelivery(quoteId).catch((e) => console.error("bbq delivery line", e));
  // the rep's price raise covers every line, including ones just added or changed (src/lib/price-raise.ts)
  await applyRaise(quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const best = Math.max(0, ...q.options.map((o) => optionTotals(o.lineItems).price));
  // a percent discount stays that percent of the current price (David 2026-12-17)
  const discount = q.discountPercent != null ? discountFromPercent(best, Number(q.discountPercent)) : Number(q.discount);
  const { total } = applyDiscount(best, discount);
  await db.quote.update({ where: { id: quoteId }, data: { total, ...(q.discountPercent != null && discount !== Number(q.discount) ? { discount } : {}) } });
  if (q.opportunityId && !["converted", "approved"].includes(q.status))
    await db.opportunity.update({ where: { id: q.opportunityId }, data: { value: total } });
  revalidatePath(`/quotes/${quoteId}`);
}

export async function createQuote(formData: FormData) {
  const session = await requireAccess("quotes", "create");
  const { user } = session;
  const customerId = str(formData, "customerId");
  await assertCustomer(session, customerId);
  const q = await createDraftQuote(user.id, customerId, str(formData, "title") || null);
  redirect(`/quotes/${q.id}`);
}

type CopyableLine = Prisma.QuoteLineItemGetPayload<{ include: { selections: true } }>;
/** One quote line as it is (design lines, choices, sections and picks included), for copying a quote or an option. */
const copyLine = (l: CopyableLine) => ({ productId: l.productId, name: l.name, description: l.description, quantity: l.quantity, unit: l.unit, unitPrice: l.unitPrice, unitCost: l.unitCost,
  isOptional: l.isOptional, choiceGroup: l.choiceGroup, section: l.section, qtyNote: l.qtyNote, designKey: l.designKey, turfRolls: l.turfRolls, townUp: l.townUp, raiseUp: l.raiseUp, order: l.order,
  selections: { create: l.selections.map((x) => ({ groupId: x.groupId, optionId: x.optionId, appliedDiff: x.appliedDiff, pickedBy: x.pickedBy })) } });

export async function addOption(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const { user } = session;
  const quoteId = str(formData, "quoteId"), copyFrom = str(formData, "copyFrom");
  await ownQuote(session, quoteId);
  const count = await db.quoteOption.count({ where: { quoteId } });
  const source = copyFrom ? await db.quoteOption.findFirst({ where: { id: copyFrom, quoteId }, include: { lineItems: { orderBy: { order: "asc" }, include: { selections: true } } } }) : null;
  // "Duplicate Option A" (David 2026-12-15): the copy gets its own designs (3D pergola / BBQ and site drawing) to change
  // without touching Option A, plus every line as it is, design lines and picks included.
  const o = await db.quoteOption.create({ data: { quoteId, name: OPTION_NAMES[count] ?? `Option ${count + 1}`, order: count,
    ...(source?.pergolaDesign ? { pergolaDesign: source.pergolaDesign } : {}), ...(source?.bbqDesign ? { bbqDesign: source.bbqDesign } : {}),
    lineItems: source ? { create: source.lineItems.map(copyLine) } : undefined } });
  if (source) {
    await copyOptionPics(quoteId, source.id, quoteId, o.id);
    // Make quote names the option after its drawing, so the copied drawing takes the new option's name
    await copyOptionDrawings(source.id, quoteId, o.id, user.id, (n) => (n === source.name ? o.name : `${n} (${o.name})`));
  }
  await audit(user.id, "quote", quoteId, "add_option", { optionId: o.id, copiedFrom: copyFrom || null });
  await recalc(quoteId);
  redirect(`/quotes/${quoteId}?option=${o.id}`);
}

export async function renameOption(formData: FormData) {
  await ownOption(await requireAccess("quotes", "edit"), str(formData, "optionId"));
  const o = await db.quoteOption.update({ where: { id: str(formData, "optionId") }, data: { name: str(formData, "name") || "Option" } });
  revalidatePath(`/quotes/${o.quoteId}`);
}

export async function deleteOption(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const { user } = session;
  await ownOption(session, str(formData, "optionId"));
  const o = await db.quoteOption.findUniqueOrThrow({ where: { id: str(formData, "optionId") } });
  if ((await db.quoteOption.count({ where: { quoteId: o.quoteId } })) <= 1) return;
  await db.quoteOption.delete({ where: { id: o.id } });
  await audit(user.id, "quote", o.quoteId, "delete_option", { name: o.name });
  await recalc(o.quoteId);
  redirect(`/quotes/${o.quoteId}`);
}

export async function addLine(formData: FormData) {
  const optionId = str(formData, "optionId");
  await ownOption(await requireAccess("quotes", "edit"), optionId);
  const productId = str(formData, "productId");
  const option = await db.quoteOption.findUniqueOrThrow({ where: { id: optionId } });
  const order = await db.quoteLineItem.count({ where: { optionId } });
  const qty = num(formData, "quantity") || 1;
  if (productId) {
    const p = await db.product.findUniqueOrThrow({ where: { id: productId } });
    // out-of-town jobs: the price book price + the out-of-town extra (David 2026-12-09, src/lib/out-of-town.ts)
    const q = await db.quote.findUniqueOrThrow({ where: { id: option.quoteId }, select: { arcsiteProjectId: true } });
    const up = !q.arcsiteProjectId && (await quoteIsFar(option.quoteId)) ? lineTownUp(p, { quantity: qty }, await townRates()) : 0;
    await db.quoteLineItem.create({ data: { optionId, productId, name: p.name, description: p.description, unit: p.unit, quantity: qty,
      unitPrice: p.price.add(up), townUp: up || null, unitCost: p.materialCost.add(p.laborCost), order, isOptional: formData.get("isOptional") === "on", section: p.section, choiceGroup: p.choiceGroup } });
    // every quote carries Operations & Logistics once (in-town or out-of-town item)
    if (!OPS_ITEM.test(p.name)) await ensureOps(option.quoteId).catch((e) => console.error("ops line", e));
  } else {
    await db.quoteLineItem.create({ data: { optionId, name: str(formData, "name") || "Custom item", unit: (str(formData, "unit") || "EACH") as PricingUnit,
      quantity: qty, unitPrice: num(formData, "unitPrice"), unitCost: num(formData, "unitCost"), order, isOptional: formData.get("isOptional") === "on" } });
  }
  await recalc(option.quoteId);
}

export async function updateLine(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const { perms } = session;
  const id = str(formData, "lineId");
  await ownLine(session, id);
  const line = await db.quoteLineItem.findUniqueOrThrow({ where: { id }, include: { option: { include: { quote: { select: { status: true, raisePercent: true } } } } } });
  // The price box shows the price before the quote's price raise; the raise goes back on top of what was typed.
  const typed = num(formData, "unitPrice"), wasUp = Number(line.raiseUp ?? 0);
  const up = RAISE_LOCKED.includes(line.option.quote.status) ? wasUp : skipsRaise({ name: str(formData, "name") || line.name, designKey: line.designKey }) ? 0 : raiseFor(typed, Number(line.option.quote.raisePercent ?? 0));
  const data: Prisma.QuoteLineItemUpdateInput = { name: str(formData, "name") || line.name, quantity: num(formData, "quantity"),
    unitPrice: Math.round((typed + up) * 100) / 100, raiseUp: up || null, isOptional: formData.get("isOptional") === "on" };
  // A changed quantity replaces the customer-facing quantity note (e.g. "82.37 lin ft" from ArcSite).
  if (line.qtyNote && num(formData, "quantity") !== Number(line.quantity)) data.qtyNote = null;
  // ...and a turf line's roll list from the drawing no longer matches a hand-typed quantity
  if (line.turfRolls.length && num(formData, "quantity") !== Number(line.quantity)) data.turfRolls = [];
  // a hand-typed price replaces the out-of-town extra that was in it
  if (typed !== Math.round((Number(line.unitPrice) - wasUp) * 100) / 100) data.townUp = 0;
  if (formData.has("choiceGroup")) data.choiceGroup = str(formData, "choiceGroup").slice(0, 60) || null;
  if (can(perms, "quotes", "approve") && formData.has("unitCost")) data.unitCost = num(formData, "unitCost");
  await db.quoteLineItem.update({ where: { id }, data });
  await recalc(line.option.quoteId);
}

/** Out-of-town prices on or off for the whole quote (the rep's call when the map got it wrong) */
export async function setOutOfTown(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId"), far = str(formData, "far") === "1";
  await ownQuote(session, quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { status: true } });
  if (["approved", "converted", "archived"].includes(q.status)) return;
  const n = await applyTownPricing(quoteId, far);
  await audit(session.user.id, "quote", quoteId, "out_of_town", { far, lines: n });
  await recalc(quoteId);
}

/**
 * Price raise (David 2026-12-09): the rep raises every line by a percent, up to Settings quotes.maxRaisePercent.
 * 0 takes it off. Not once the quote is signed.
 */
export async function setRaise(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { status: true, raisePercent: true } });
  if (RAISE_LOCKED.includes(q.status)) return;
  const max = Math.max(0, Number(await getSetting("quotes.maxRaisePercent")) || 0);
  const pct = Math.round(Math.min(Math.max(num(formData, "percent"), 0), max) * 100) / 100;
  await db.quote.update({ where: { id: quoteId }, data: { raisePercent: pct || null } });
  const lines = await applyRaise(quoteId, pct);
  await audit(session.user.id, "quote", quoteId, "price_raise", { from: Number(q.raisePercent ?? 0), to: pct, lines });
  await recalc(quoteId);
}

/**
 * Description of work (David 2026-12-09): the rep writes the job in plain words. The customer sees it on the
 * proposal and contract, the crew on the work order. Locked once the customer approves.
 */
export async function setWorkDescription(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { status: true } });
  if (WORK_DESC_LOCKED.includes(q.status)) return;
  const text = String(formData.get("workDescription") ?? "").replace(/\r\n/g, "\n").trim().slice(0, 5000);
  await db.quote.update({ where: { id: quoteId }, data: { workDescription: text || null } });
  await audit(session.user.id, "quote", quoteId, "work_description", { length: text.length });
  revalidatePath(`/quotes/${quoteId}`);
}

export async function deleteLine(formData: FormData) {
  await ownLine(await requireAccess("quotes", "edit"), str(formData, "lineId"));
  const line = await db.quoteLineItem.delete({ where: { id: str(formData, "lineId") }, include: { option: true } });
  await recalc(line.option.quoteId);
}

/** Training practice customers: no manager is asked, so the rep can finish the practice run (the walkthrough explains real approvals). */
async function practiceQuote(quoteId: string) {
  return !!(await db.quote.findUnique({ where: { id: quoteId }, select: { customer: { select: { isTest: true } } } }))?.customer.isTest;
}

export async function setDiscount(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const { user, perms } = session;
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const { price: best, raise } = bestOption(q.options);
  // the % choice is saved so the box still shows % after saving (David 2026-12-17: it kept going back to $)
  const pct = str(formData, "mode") === "percent" && num(formData, "discount") > 0 ? Math.min(num(formData, "discount"), 100) : null;
  const amount = pct != null ? discountFromPercent(best, pct) : num(formData, "discount");
  // measured from the price before the rep's price raise (David 2026-12-09): taking the raise back off needs no manager
  const { percent } = offOriginal(best, Math.min(Math.max(amount, 0), best), raise);
  const limit = await getSetting("quotes.discountApprovalPercent");
  // above the limit needs Quotes › Approve; above 15% needs the Owner/Admin tier (governance 2026-12-20)
  const needsApproval = !canApproveDiscount({ percent, limit, canApprove: can(perms, "quotes", "approve"), roleKey: user.role.key }) && !(await practiceQuote(quoteId));
  await db.quote.update({ where: { id: quoteId }, data: { discount: amount, discountPercent: pct, discountStatus: amount <= 0 ? "none" : needsApproval ? "pending" : "approved",
    discountApprovedById: needsApproval || amount <= 0 ? null : user.id } });
  await audit(user.id, "quote", quoteId, "discount", { amount, percent: Math.round(percent * 10) / 10, needsApproval });
  if (needsApproval && amount > 0) await alertDiscountNeedsApproval(quoteId, user.id, { amount, percent, limit }).catch((e) => console.error("approval alert", e));
  await recalc(quoteId);
}

/** Percent off the price before any raise, as setDiscount/setIncentive measure it. */
async function quotePercentOff(quoteId: string, extra = 0) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const { price: best, raise } = bestOption(q.options);
  return offOriginal(best, Math.min(Math.max(Number(q.discount) + extra, 0), best), raise).percent;
}

export async function approveDiscount(formData: FormData) {
  const { user } = await requireAccess("quotes", "approve");
  const quoteId = str(formData, "quoteId");
  const decision = str(formData, "decision") === "reject" ? "rejected" : "approved";
  if (decision === "approved") {
    const percent = await quotePercentOff(quoteId);
    if (discountTier(percent, await getSetting("quotes.discountApprovalPercent")) === "owner" && !isOwnerTier(user.role.key))
      throw new Error(`Discounts over ${OWNER_TIER_PERCENT}% need David or an Admin to approve`);
  }
  await db.quote.update({ where: { id: quoteId }, data: { discountStatus: decision, discountApprovedById: user.id,
    ...(decision === "rejected" ? { discount: 0, discountPercent: null } : {}) } });
  await audit(user.id, "quote", quoteId, `discount_${decision}`);
  await alertQuoteDecision(quoteId, user.id, "discount", decision === "approved").catch((e) => console.error("approval alert", e));
  await recalc(quoteId);
}

/** Opens the customer's proposal full screen for the rep to walk through in the home (makes the link if needed). */
export async function presentQuote(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  if (q.discountStatus === "pending") throw new Error("Discount is waiting for manager approval");
  if (!q.options.some((o) => o.lineItems.length)) throw new Error("Add at least one line item first");
  const pergola = (await pergolaSendBlock(quoteId)) ?? (await bbqSendBlock(quoteId));
  if (pergola) redirect(`/quotes/${quoteId}?senderror=${encodeURIComponent(pergola)}`);

  const token = q.publicToken ?? randomBytes(18).toString("base64url");
  if (!q.publicToken || q.status === "draft") {
    await db.quote.update({ where: { id: quoteId }, data: { publicToken: token, status: q.status === "draft" ? "sent" : q.status, sentAt: q.sentAt ?? new Date(), ...(q.sentAt ? {} : { expiresAt: new Date(Date.now() + (await getSetting("quotes.expiryDays")) * 86_400_000) }) } });
    await advanceDeal(q.opportunityId, "quote_presented", `quote #${q.number} presented`, session.user.id);
    await db.activity.create({ data: { type: "quote_sent", body: `Quote #${q.number} presented in person`, customerId: q.customerId, opportunityId: q.opportunityId, userId: session.user.id } });
  }
  // The company slides (Settings > Presentation) play first when there are any; the deck page skips itself otherwise.
  redirect(`/q/${token}/deck`);
}

/** Rep sets (or clears) a color/material pick on a line, adds a pick group to a line, or drops one. */
export async function setLineSelection(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const lineId = str(formData, "lineId"), groupId = str(formData, "groupId");
  await ownLine(session, lineId);
  const line = await db.quoteLineItem.findUniqueOrThrow({ where: { id: lineId }, include: { option: { select: { quoteId: true } } } });
  if (formData.get("drop")) await removeGroup(lineId, groupId);
  else if (formData.get("add")) await offerGroup(lineId, str(formData, "addGroupId"));
  else await applyPick(lineId, groupId, str(formData, "optionId") || null, session.user.name ?? "rep");
  await recalc(line.option.quoteId);
}

/**
 * Everything "sending" a quote does no matter how it goes out (email or Ryze's text line): checks it's
 * ready, makes the customer link, marks it sent (expiry starts on the first send), moves the deal and logs it.
 */
async function markQuoteSent(session: Awaited<ReturnType<typeof requireAccess>>, quoteId: string, how: string) {
  const { user } = session;
  await ownQuote(session, quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  if (q.discountStatus === "pending") return { error: "The discount is waiting for manager approval, so the quote can't go out yet." } as const;
  if (!q.options.some((o) => o.lineItems.length)) return { error: "Add at least one line item before sending." } as const;
  const block = (await pergolaSendBlock(quoteId)) ?? (await bbqSendBlock(quoteId));
  if (block) return { error: block } as const;

  const token = q.publicToken ?? randomBytes(18).toString("base64url");
  await db.quote.update({ where: { id: quoteId }, data: { publicToken: token, status: q.status === "draft" ? "sent" : q.status, sentAt: q.sentAt ?? new Date(), ...(q.sentAt ? {} : { expiresAt: new Date(Date.now() + (await getSetting("quotes.expiryDays")) * 86_400_000) }) } });
  await advanceDeal(q.opportunityId, "quote_presented", `quote #${q.number} sent`, user.id);
  await db.activity.create({ data: { type: "quote_sent", body: `Quote #${q.number} sent${how ? ` ${how}` : ""}`, customerId: q.customerId, opportunityId: q.opportunityId, userId: user.id } });
  await audit(user.id, "quote", quoteId, "send", how ? { how } : undefined);
  return { q, url: `${site()}/q/${token}` } as const;
}

export async function sendQuote(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId");
  const m = await markQuoteSent(session, quoteId, "by email");
  if ("error" in m) redirect(`/quotes/${quoteId}?senderror=${encodeURIComponent(m.error!)}`);
  const { q, url } = m;
  const r = await emailCustomer({ customerId: q.customerId, userId: session.user.id, opportunityId: q.opportunityId,
    subject: `Your Ryze Outdoor Creations proposal${q.title ? `: ${q.title}` : ""}`,
    paragraphs: ["Thank you for meeting with us. Your proposal is ready to view.", "You can look over your options, pick colors and materials, and approve it right from the link below."],
    button: { label: "View my proposal", url }, log: `quote #${q.number}` });
  revalidatePath(`/quotes/${quoteId}`);
  redirect(`/quotes/${quoteId}?${r.sent ? `sendok=${encodeURIComponent(`Emailed to ${r.to}.`)}` : `senderror=${encodeURIComponent(r.reason)}`}`);
}

/** The text that goes to the customer: the rep's message, then the proposal link on its own line. */
const quoteTextBody = (message: string, url: string) => `${message.trim().slice(0, 600)}${message.trim() ? "\n" : ""}${url}`;

/** Send by text from Ryze's texting line (GoHighLevel), so it shows in the customer's text conversation in RyzeOS. */
export async function textQuote(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const q0 = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { customer: { select: { phone: true, textOptOut: true, displayName: true, isTest: true } } } });
  const c = q0.customer;
  const pre = c.isTest ? "This is a practice customer, so no text was sent." : !c.phone ? "This customer has no phone number on file. Add one on their page first."
    : c.textOptOut ? `${c.displayName} texted STOP, so texts from Ryze's line are blocked. Email the quote instead.` : null;
  if (pre) redirect(`/quotes/${quoteId}?senderror=${encodeURIComponent(pre)}`);
  const m = await markQuoteSent(session, quoteId, "by text");
  if ("error" in m) redirect(`/quotes/${quoteId}?senderror=${encodeURIComponent(m.error!)}`);
  let error: string | null = null;
  try { await sendCustomerText(m.q.customerId, quoteTextBody(str(formData, "message"), m.url), session.user.id); }
  catch (e) { error = `The text didn't go out: ${(e as Error).message}`; }
  revalidatePath(`/quotes/${quoteId}`);
  redirect(`/quotes/${quoteId}?${error ? `senderror=${encodeURIComponent(error)}` : `sendok=${encodeURIComponent(`Texted to ${c.phone}. It's in their text conversation too.`)}`}`);
}

/** "Sign today" offer: an extra amount off if they sign before it ends. Over the discount limit (with the discount) it needs a manager. */
export async function setIncentive(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const { user, perms } = session;
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  if (formData.get("clear")) {
    await db.quote.update({ where: { id: quoteId }, data: { incentiveAmount: null, incentiveLabel: null, incentiveExpiresAt: null, incentiveStatus: null } });
    await audit(user.id, "quote", quoteId, "incentive_cleared");
    return revalidatePath(`/quotes/${quoteId}`);
  }
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { include: { lineItems: true } } } });
  const { price: best, raise } = bestOption(q.options);
  const amount = num(formData, "amount");
  if (amount <= 0) return;
  const ends = str(formData, "ends");
  // "today" = 11:59 PM Arizona time tonight; otherwise a number of hours from now.
  const expires = ends === "today" ? new Date(`${new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" })}T23:59:00-07:00`) : new Date(Date.now() + (Number(ends) || 48) * 3_600_000);
  const { percent } = offOriginal(best, Math.min(best, Number(q.discount) + amount), raise);
  const limit = await getSetting("quotes.discountApprovalPercent");
  const status = !canApproveDiscount({ percent, limit, canApprove: can(perms, "quotes", "approve"), roleKey: user.role.key }) && !(await practiceQuote(quoteId)) ? "pending" : "approved";
  await db.quote.update({ where: { id: quoteId }, data: { incentiveAmount: amount, incentiveLabel: str(formData, "label").slice(0, 80) || "Sign today and save", incentiveExpiresAt: expires, incentiveStatus: status } });
  await audit(user.id, "quote", quoteId, "incentive", { amount, expires, status });
  if (status === "pending") await alertIncentiveNeedsApproval(quoteId, user.id, { amount, label: str(formData, "label").slice(0, 80) || "Sign today and save" }).catch((e) => console.error("approval alert", e));
  revalidatePath(`/quotes/${quoteId}`);
}

export async function approveIncentive(formData: FormData) {
  const { user } = await requireAccess("quotes", "approve");
  const quoteId = str(formData, "quoteId");
  const ok = str(formData, "decision") !== "reject";
  if (ok) {
    const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { incentiveAmount: true } });
    const percent = await quotePercentOff(quoteId, Number(q.incentiveAmount ?? 0));
    if (discountTier(percent, await getSetting("quotes.discountApprovalPercent")) === "owner" && !isOwnerTier(user.role.key))
      throw new Error(`Savings over ${OWNER_TIER_PERCENT}% in total need David or an Admin to approve`);
  }
  await db.quote.update({ where: { id: quoteId }, data: ok ? { incentiveStatus: "approved" } : { incentiveAmount: null, incentiveLabel: null, incentiveExpiresAt: null, incentiveStatus: null } });
  await audit(user.id, "quote", quoteId, ok ? "incentive_approved" : "incentive_rejected");
  await alertQuoteDecision(quoteId, user.id, "savings offer", ok).catch((e) => console.error("approval alert", e));
  revalidatePath(`/quotes/${quoteId}`);
}

/** The customer's yard as it is today, shown beside the design on the proposal ("before and after"). */
export async function uploadYardPhoto(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  if (formData.get("clear")) {
    await db.quoteImage.deleteMany({ where: { quoteId, source: "yard" } });
    return revalidatePath(`/quotes/${quoteId}`);
  }
  const removeId = str(formData, "removeId");
  if (removeId) {
    await db.quoteImage.deleteMany({ where: { id: removeId, quoteId, source: "yard" } });
    revalidatePath(`/quotes/${quoteId}`);
    redirect(`/quotes/${quoteId}?photos=${Date.now()}#yard-photos`);
  }
  // Several photos at once (the browser shrinks each one first); each is added to the quote's yard photos.
  const files = formData.getAll("photo").filter((f): f is File => f instanceof File && f.size > 0 && f.type.startsWith("image/") && f.size <= 6_000_000).slice(0, 12);
  for (const file of files) await db.quoteImage.create({ data: { quoteId, source: "yard", mime: file.type, data: Buffer.from(await file.arrayBuffer()) } });
  if (files.length) await audit(session.user.id, "quote", quoteId, "yard_photo", { added: files.length });
  revalidatePath(`/quotes/${quoteId}`);
  redirect(`/quotes/${quoteId}?photos=${Date.now()}#yard-photos`);
}

export async function deleteQuote(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const { user, perms } = session;
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { contract: { select: { id: true, number: true, status: true } } } });
  // The customer page's quick delete sends `back` so problems show there instead of on the quote.
  const back = str(formData, "back");
  const fromCustomer = back === `/customers/${q.customerId}`;
  const no = (msg: string) => redirect(fromCustomer ? `${back}?qderror=${encodeURIComponent(msg)}#quotes` : `/quotes/${q.id}?delerror=${encodeURIComponent(msg)}`);
  if (!canDeleteQuote(perms, q)) no("Only a manager can delete a quote that was already sent.");
  if (q.contract && q.contract.status !== "void") no(`Void contract #${q.contract.number} first, then you can delete this quote.`);
  const live = await db.job.findFirst({ where: { quoteId, stage: { isLost: false } }, select: { number: true } });
  if (live) no(`Project #${live.number} was made from this quote, so it can't be deleted.`);
  await db.financingLoan.updateMany({ where: { quoteId }, data: { quoteId: null } });
  await db.job.updateMany({ where: { quoteId }, data: { quoteId: null } });
  if (q.contract) {
    // A voided contract goes with its quote, along with its voided invoices and any payments recorded on them.
    const invoices = await db.invoice.findMany({ where: { contractId: q.contract.id }, select: { id: true } });
    await db.$transaction([
      db.payment.deleteMany({ where: { invoiceId: { in: invoices.map((i) => i.id) } } }),
      db.invoice.deleteMany({ where: { id: { in: invoices.map((i) => i.id) } } }),
      db.contract.delete({ where: { id: q.contract.id } }),
    ]);
  }
  await db.quote.delete({ where: { id: quoteId } });
  await audit(user.id, "quote", quoteId, "delete", { number: q.number, title: q.title, total: Number(q.total) });
  await db.activity.create({ data: { type: "note", body: `Quote #${q.number}${q.title ? ` (${q.title})` : ""} was deleted.`, customerId: q.customerId, userId: user.id } });
  if (q.opportunityId) {
    const left = await db.quote.findFirst({ where: { opportunityId: q.opportunityId }, orderBy: { updatedAt: "desc" }, select: { total: true } });
    await db.opportunity.update({ where: { id: q.opportunityId }, data: { value: left?.total ?? 0 } });
  }
  revalidatePath("/quotes");
  revalidatePath(`/customers/${q.customerId}`);
  redirect(`/customers/${q.customerId}?deleted=quote&n=${q.number}${fromCustomer ? "#quotes" : ""}`);
}

/** Copies a quote (all options and lines) into a new draft quote on the same deal, e.g. to start again after a contract was voided. */
export async function copyQuote(formData: FormData) {
  const session = await requireAccess("quotes", "create");
  const { user } = session;
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const src = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { options: { orderBy: { order: "asc" }, include: { lineItems: { orderBy: { order: "asc" }, include: { selections: true } } } } } });
  const opp = src.opportunityId ? await db.opportunity.findUnique({ where: { id: src.opportunityId }, include: { stage: true } }) : null;
  const expiryDays = await getSetting("quotes.expiryDays");
  const last = await db.quote.aggregate({ _max: { number: true } });
  const q = await db.quote.create({ data: { number: (last._max.number ?? 0) + 1, title: src.title, status: "draft", customerId: src.customerId, propertyId: src.propertyId,
    opportunityId: opp && !opp.stage.isWon && !opp.stage.isLost ? opp.id : null, createdById: user.id, notes: `Copied from quote #${src.number}`,
    expiresAt: new Date(Date.now() + expiryDays * 86_400_000), outOfTown: src.outOfTown, raisePercent: src.raisePercent, workDescription: src.workDescription } });
  // Each option comes over with its own copy of its designs (David 2026-12-15): 3D pergola / BBQ designs and their
  // pictures, and the site drawings as new drawings of the copy's own, so changing the copy never changes the original.
  for (const o of src.options) {
    const copy = await db.quoteOption.create({ data: { quoteId: q.id, name: o.name, order: o.order, selected: o.selected,
      ...(o.pergolaDesign ? { pergolaDesign: o.pergolaDesign } : {}), ...(o.bbqDesign ? { bbqDesign: o.bbqDesign } : {}),
      lineItems: { create: o.lineItems.map(copyLine) } } });
    await copyOptionPics(src.id, o.id, q.id, copy.id);
    await copyOptionDrawings(o.id, q.id, copy.id, user.id);
  }
  // quote-wide pictures (the yard photo) come along too
  const yard = await db.quoteImage.findMany({ where: { quoteId: src.id, optionId: null, lineItemId: null, source: "yard" }, orderBy: { createdAt: "asc" }, select: { source: true, mime: true, data: true } });
  for (const pic of yard) await db.quoteImage.create({ data: { quoteId: q.id, source: pic.source, mime: pic.mime, data: pic.data } });
  await audit(user.id, "quote", q.id, "copy", { from: src.id });
  await markRanFromQuote(q, user.id);
  await recalc(q.id);
  redirect(`/quotes/${q.id}`);
}

/** The GoodLeap plan the rep expects the customer to take, so the dealer fee is known before signing. Internal only. */
export async function setGoodleapPlan(formData: FormData) {
  const session = await requireAccess("quotes", "edit");
  const quoteId = str(formData, "quoteId");
  await ownQuote(session, quoteId);
  const { goodleapPlans } = await import("@/lib/goodleap-plans");
  const name = str(formData, "plan");
  const plan = name ? (await goodleapPlans()).find((p) => p.name === name) : null;
  await db.quote.update({ where: { id: quoteId }, data: { goodleapPlan: plan?.name ?? null, dealerFeePercent: plan?.fee ?? null } });
  await audit(session.user.id, "quote", quoteId, "goodleap_plan", { plan: plan?.name ?? null, fee: plan?.fee ?? null });
  revalidatePath(`/quotes/${quoteId}`);
}
