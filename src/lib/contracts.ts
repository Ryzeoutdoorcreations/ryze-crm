/**
 * Contracts: made from an approved quote, signed by the customer (on the rep's iPad or their own device), then
 * paid. Each step moves the sales deal on its own:
 *   contract sent → Contract Pending
 *   signed → one invoice for the whole job is created (deposit due now; the deposit and GoodLeap's funding are payments on it);
 *            paying cash → Deposit Pending      GoodLeap financing → Financing Pending
 *   deposit in (or waived by a manager) AND financing approved (cash deals need none) → Schedule Install
 *   rep picks the install date → Closed Won: the project is created in production (Scheduled By Rep) with
 *            its install visit on the calendar and the invoices attached, then the customer sees the welcome page.
 */
import { alertDepositWaiverDecision, alertDepositWaiverNeedsApproval } from "./approval-alerts";
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { paymentReceivedMessage, portalWelcomeMessage } from "./customer-messages";
import { autoSendUpdates } from "./customer-updates";
import { audit } from "./audit";
import { selectionsForLines, selectionText } from "./selections";
import { getSetting } from "./settings";
import { gateMessage, installPhotoGate } from "./photos";
import { applyDiscount, raiseTotal } from "./quote-math";
import { celebrateSignedContract, refreshSaleCard } from "./sale-celebration";
import { advanceDeal, createProjectFromDeal, moveDeal, salesStage, productionStage } from "./sales-flow";

export type ScopeItem = { name: string; description: string | null; quantity: number; unit: string; unitPrice: number; total: number; qtyNote?: string | null };
/** raise = how much of the subtotal is the rep's price raise (src/lib/price-raise.ts); the discount limit counts from subtotal − raise */
/** notes = the quote's Description of work (David 2026-12-09), copied in so the signed contract keeps the words the customer read */
export type Scope = { option: string; items: ScopeItem[]; subtotal: number; discount: number; total: number; raise?: number; notes?: string };

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Next number after the highest in use; retried by the caller if two are made at once. */
async function nextNumber(kind: "contract" | "invoice") {
  const last = kind === "contract" ? await db.contract.aggregate({ _max: { number: true } }) : await db.invoice.aggregate({ _max: { number: true } });
  return (last._max.number ?? 0) + 1;
}

export async function withNumber<T>(kind: "contract" | "invoice", make: (n: number) => Promise<T>) {
  for (let attempt = 0; ; attempt++) {
    try { return await make(await nextNumber(kind)); }
    catch (e) { if (attempt < 3 && (e as { code?: string }).code === "P2002") continue; throw e; }
  }
}

export async function createContractFromQuote(quoteId: string, opts: { paymentMethod: "cash" | "financing"; depositAmount?: number }, userId: string | null) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { contract: true, options: { include: { lineItems: { orderBy: { order: "asc" } } } } } });
  if (q.contract) return q.contract;
  if (!["approved", "converted"].includes(q.status)) throw new Error("The customer has to approve the quote first.");
  const option = q.options.find((o) => o.id === q.approvedOptionId) ?? q.options.find((o) => o.selected);
  if (!option) throw new Error("This quote has no approved option.");
  const sels = await selectionsForLines(option.lineItems);
  const unpicked = option.lineItems.filter((l) => !l.isOptional).flatMap((l) => (sels.get(l.id) ?? []).filter((s) => !s.pickedId).map((s) => `${s.groupName} for ${l.name}`));
  if (unpicked.length) throw new Error(`Choose the colors first: ${unpicked.join(", ")}.`);
  const items: ScopeItem[] = option.lineItems.filter((l) => !l.isOptional).map((l) => ({
    name: l.name, description: [l.description, selectionText(sels.get(l.id))].filter(Boolean).join("\n") || null, quantity: Number(l.quantity), unit: l.unit, unitPrice: Number(l.unitPrice), total: r2(Number(l.quantity) * Number(l.unitPrice)), qtyNote: l.qtyNote }));
  const subtotal = r2(items.reduce((s, i) => s + i.total, 0));
  const { total } = applyDiscount(subtotal, Number(q.discount));
  const raise = raiseTotal(option.lineItems);
  const scope: Scope = { option: option.name, items, subtotal, discount: r2(subtotal - total), total, ...(raise > 0 ? { raise } : {}), ...(q.workDescription ? { notes: q.workDescription } : {}) };
  const [terms, depositPercent] = await Promise.all([getSetting("contracts.terms"), depositPercentFor(opts.paymentMethod)]);
  const deposit = opts.depositAmount ?? r2((total * depositPercent) / 100);
  const contract = await withNumber("contract", (number) => db.contract.create({ data: {
    number, quoteId, opportunityId: q.opportunityId, customerId: q.customerId, title: q.title ?? `Quote #${q.number}`,
    scope: scope as unknown as Prisma.InputJsonValue, terms, total, depositAmount: Math.min(Math.max(deposit, 0), total),
    paymentMethod: opts.paymentMethod, createdById: userId } }));
  await db.activity.create({ data: { type: "contract_created", body: `Contract #${contract.number} created from quote #${q.number}`, customerId: q.customerId, opportunityId: q.opportunityId, userId } });
  await audit(userId, "contract", contract.id, "create", { quoteId, paymentMethod: opts.paymentMethod, deposit: Number(contract.depositAmount) });
  return contract;
}

/** Makes the signing link and moves the deal to Contract Pending. */
export async function sendContract(contractId: string, userId: string | null) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status === "void") throw new Error("This contract was voided.");
  const publicToken = c.publicToken ?? randomBytes(18).toString("base64url");
  await db.contract.update({ where: { id: contractId }, data: { publicToken, status: c.status === "draft" ? "sent" : c.status, sentAt: c.sentAt ?? new Date() } });
  await advanceDeal(c.opportunityId, "contract_pending", `contract #${c.number} sent`, userId);
  await db.activity.create({ data: { type: "contract_sent", body: `Contract #${c.number} sent for signature`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "send");
  return publicToken;
}

export async function signContract(token: string, sig: { name: string; signature: string; ip: string | null; agent: string | null }) {
  const c = await db.contract.findUnique({ where: { publicToken: token } });
  if (!c || c.status === "void" || c.status === "signed") return null;
  if (!sig.name.trim() || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig.signature) || sig.signature.length > 400_000) throw new Error("Please type your name and sign in the box.");
  await db.contract.update({ where: { id: c.id }, data: { status: "signed", signedAt: new Date(), signerName: sig.name.trim().slice(0, 120), signature: sig.signature, signerIp: sig.ip, signerAgent: sig.agent?.slice(0, 300) ?? null } });
  await db.activity.create({ data: { type: "contract_signed", body: `${sig.name.trim()} signed contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId } });
  await audit(null, "contract", c.id, "customer_signed", { name: sig.name.trim(), ip: sig.ip });
  await ensureContractInvoice(c.id);
  // Customer portal welcome (David, 2026-12-01): text + email with a signed-in portal link, once per contract, right at signing.
  await portalWelcomeMessage(c.id, null);
  // 🎉 Celebration card in #show-me-the-money (David, 2026-12-02). Never throws.
  await celebrateSignedContract(c.id);
  // Pergola on the contract (David, 2026-12-02): onto the pergola install board, with its purchase order drafted. Never blocks signing.
  await import("./pergola").then((m) => m.startPergolaInstall(c.id)).catch((e) => console.error("pergola install", e));
  await placeSignedDeal(c.id);
  return c;
}

/**
 * Puts a signed deal where it belongs (David 2026-12-27): Deposit Pending until the deposit is in (Financing Pending while
 * a lender still has to approve), then Closed Won with its project in production.
 */
async function placeSignedDeal(contractId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, select: { number: true, opportunityId: true, paymentMethod: true, paymentChosenAt: true } });
  const r = await contractReadiness(contractId);
  const financing = c.paymentMethod === "financing" && !!c.paymentChosenAt && !r.financingOk;
  if (!r.ready) await advanceDeal(c.opportunityId, financing ? "financing_pending" : "deposit_pending", `contract #${c.number} signed`);
  // How they pay sets the deposit, so nothing closes before that's picked unless money is already in.
  if (c.paymentChosenAt || r.depositPaid > 0) await advanceIfReady(contractId, null);
}

/**
 * Signed deals still sitting in Rehash, Contract Pending or Schedule Install (signed before the rule above, or moved there
 * by hand) go where they belong. Runs with the hourly automations; returns how many moved.
 */
export async function settleSignedDeals() {
  const contracts = await db.contract.findMany({ where: { status: "signed", installAt: null, customer: { isTest: false },
    opportunity: { stage: { pipeline: "SALES", key: { in: ["rehash", "contract_pending", "schedule_install"] } } } },
    orderBy: { signedAt: "desc" }, select: { id: true, opportunityId: true, opportunity: { select: { stageId: true } } } });
  const seen = new Set<string>();
  let moved = 0;
  for (const c of contracts) {
    if (!c.opportunityId || seen.has(c.opportunityId)) continue;
    seen.add(c.opportunityId);
    try {
      await placeSignedDeal(c.id);
      const now = await db.opportunity.findUnique({ where: { id: c.opportunityId }, select: { stageId: true } });
      if (now && now.stageId !== c.opportunity?.stageId) moved++;
    } catch (e) { console.error("signed deal", c.id, e); }
  }
  return moved;
}

/** GoodLeap approved the loan: the deal waits for the deposit (or the funding) next. */
export async function markFinancingApproved(contractId: string, userId: string | null) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") throw new Error("The contract has to be signed first.");
  if (c.financingApprovedAt) return;
  await db.contract.update({ where: { id: contractId }, data: { financingApprovedAt: c.financingApprovedAt ?? new Date() } });
  await db.activity.create({ data: { type: "financing_approved", body: `Financing approved by ${lenderName(c)} for contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "financing_approved", { lender: lenderName(c) });
  await advanceDeal(c.opportunityId, "deposit_pending", "financing approved", userId);
  await advanceIfReady(contractId, userId);
}

/** Who finances a financed contract: GoodLeap unless another lender was picked after a decline. */
export const lenderName = (c: { financingLender?: string | null }) => c.financingLender || "GoodLeap";

/** The other financing companies Ryze can send a customer to (Settings > Contracts), one per line. */
export async function otherLenders() {
  return (await getSetting("financing.otherLenders")).split("\n").map((s) => s.trim()).filter(Boolean);
}

/**
 * The lender didn't approve the customer (David, 2026-12-01). The rep picks what's next: a cash deal (card/check,
 * 50% deposit, see switchPaymentMethod) or another financing company from Settings > Contracts, which then has to
 * approve it before the install can be booked. Logged with who and when; the declined lenders stay on the contract.
 */
export async function markFinancingDeclined(contractId: string, next: { cash: true } | { lender: string }, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") throw new Error("The contract has to be signed first.");
  if (c.paymentMethod !== "financing") throw new Error("This contract isn't financed.");
  const declined = lenderName(c);
  const choices = ["GoodLeap", ...(await otherLenders())].filter((l) => l !== declined && !c.financingDeclined.includes(l));
  if ("lender" in next && !choices.includes(next.lender)) throw new Error(`Pick a lender from the list (Settings > Contracts).`);
  await db.contract.update({ where: { id: contractId }, data: { financingDeclined: [...c.financingDeclined.filter((l) => l !== declined), declined] } });
  await audit(userId, "contract", contractId, "financing_declined", { lender: declined, next: "cash" in next ? "cash" : next.lender });
  if ("cash" in next) {
    await db.activity.create({ data: { type: "note", body: `${declined} didn't approve the financing on contract #${c.number}. Switching to a cash deal.`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
    await switchPaymentMethod(contractId, "cash", `${declined} didn't approve`, userId);
    return;
  }
  await db.contract.update({ where: { id: contractId }, data: { financingLender: next.lender === "GoodLeap" ? null : next.lender, financingApprovedAt: null } });
  await db.activity.create({ data: { type: "note", body: `${declined} didn't approve the financing on contract #${c.number}. Trying ${next.lender} next.`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await refreshSaleCard(contractId);
  if (c.opportunityId && !c.installAt) {
    const opp = await db.opportunity.findUnique({ where: { id: c.opportunityId }, include: { stage: true } });
    if (opp && !opp.stage.isWon && !opp.stage.isLost)
      await moveDeal(c.opportunityId, (await salesStage("financing_pending")).id, { userId, note: `contract #${c.number}: ${declined} declined, trying ${next.lender}` });
  }
}

/**
 * Records the deposit as a payment on the job's invoice (made at signing). The deal is Closed Won and its project
 * starts in production once financing is also approved; the install date is picked after that.
 */
export async function recordDeposit(contractId: string, p: { amount: number; method: string; reference?: string | null; receivedAt: Date }, userId: string | null) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") throw new Error("The contract has to be signed before recording the deposit.");
  if (!(p.amount > 0)) throw new Error("Enter the deposit amount.");
  const inv = await ensureContractInvoice(contractId);
  if (!inv) throw new Error("This contract has no invoice.");
  const paid = r2(Number(inv.paid) + p.amount), total = Math.max(Number(inv.total), paid);
  const [payment, invoice] = await db.$transaction([
    db.payment.create({ data: { invoiceId: inv.id, amount: p.amount, method: p.method, reference: p.reference || null, receivedAt: p.receivedAt } }),
    db.invoice.update({ where: { id: inv.id }, data: { total, paid, balance: r2(total - paid), status: paid >= total ? "paid" : "partial" } }),
  ]);
  await db.activity.create({ data: { type: "payment", body: `Deposit of $${p.amount.toFixed(2)} received (${p.method}) on invoice #${invoice.number} for contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "invoice", invoice.id, "deposit_recorded", { contractId, amount: p.amount, method: p.method });
  await advanceIfReady(contractId, userId);
  await paymentReceivedMessage(payment.id, userId);
  const job = c.opportunityId ? await db.job.findUnique({ where: { opportunityId: c.opportunityId } }) : null;
  return { invoice, job };
}

/**
 * The one invoice for the whole job, made when the contract is signed: the full contract price, with the deposit
 * due now. The deposit, GoodLeap's funding and any balance the customer pays are all payments on it.
 * Safe to call again; returns the existing one.
 */
export async function ensureContractInvoice(contractId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") return null;
  const existing = await db.invoice.findFirst({ where: { contractId, status: { not: "void" } }, orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  const job = c.opportunityId ? await db.job.findUnique({ where: { opportunityId: c.opportunityId }, select: { id: true } }) : null;
  const total = r2(Number(c.total));
  return withNumber("invoice", (number) => db.invoice.create({ data: {
    number, subject: `Contract #${c.number}: ${c.title}`, status: "sent", kind: "project", customerId: c.customerId, contractId: c.id, jobId: job?.id ?? null,
    publicToken: randomBytes(18).toString("base64url"),
    total, paid: 0, balance: total, issuedAt: new Date(), dueAt: null } }));
}

/** Where a signed contract stands on the way to production. */
export async function contractReadiness(contractId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, include: {
    invoices: { where: { status: { not: "void" } }, select: { paid: true } } } });
  const loans = c.paymentMethod === "financing" && !c.financingLender ? await db.financingLoan.findMany({ where: { quoteId: c.quoteId }, select: { status: true } }) : [];
  return readinessFrom(c, loans);
}

type ReadinessContract = { status: string; depositWaiver: string | null; depositAmount: unknown; paymentMethod: string | null; financingApprovedAt: Date | null;
  installAt: Date | null; invoices: { paid: unknown }[] };

/** The same readiness rule without the lookups, for screens that load many contracts at once (Carter shadow board). */
export function readinessFrom(c: ReadinessContract, loans: { status: string | null }[]) {
  const paid = c.invoices.reduce((s, i) => s + Number(i.paid), 0);
  const depositOk = c.depositWaiver === "approved" || Number(c.depositAmount) <= 0 || paid >= Number(c.depositAmount) - 0.005;
  const loanApproved = loans.some((l) => l.status && /approv|fund/i.test(l.status) && !/not.?approv|pending.?approv/i.test(l.status));
  const financingOk = c.paymentMethod !== "financing" || !!c.financingApprovedAt || loanApproved;
  return { signed: c.status === "signed", depositPaid: paid, depositOk, financingOk, ready: c.status === "signed" && depositOk && financingOk, scheduled: !!c.installAt, installAt: c.installAt };
}

/** Deposit in and financing approved: the deal is Closed Won and its project starts in production (David 2026-12-27). */
export async function advanceIfReady(contractId: string, userId: string | null) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, select: { id: true, number: true, opportunityId: true, paymentMethod: true, financingApprovedAt: true, installAt: true, depositInAt: true } });
  const r = await contractReadiness(contractId);
  // The sale counts from the moment the deposit is in (paid, waived or not needed), David 2026-12-20.
  if (r.signed && r.depositOk && !c.depositInAt) await db.contract.update({ where: { id: contractId }, data: { depositInAt: new Date() } });
  // A GoodLeap loan that shows approved counts, and is recorded on the contract.
  if (r.financingOk && c.paymentMethod === "financing" && !c.financingApprovedAt)
    await db.contract.update({ where: { id: contractId }, data: { financingApprovedAt: new Date() } });
  if (r.ready && !c.installAt && c.opportunityId) await winSignedDeal(contractId, `contract #${c.number}: deposit in${c.paymentMethod === "financing" ? " and financing approved" : ""}`, userId);
  // The 🎉 card in #show-me-the-money shows the funding source and money collected, so it follows every payment step.
  await refreshSaleCard(contractId);
  return r;
}

/** Closes the deal as won, makes sure its project exists in production and attaches the contract's invoices and loans to it. */
async function winSignedDeal(contractId: string, note: string, userId: string | null) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, select: { opportunityId: true, quoteId: true } });
  if (!c.opportunityId) return null;
  const won = await advanceDeal(c.opportunityId, "closed_won", note, userId);
  const opp = await db.opportunity.findUniqueOrThrow({ where: { id: c.opportunityId }, select: { stage: { select: { isWon: true } } } });
  const job = won ?? (opp.stage.isWon ? await createProjectFromDeal(c.opportunityId, userId) : null);
  if (!job) return null;
  await db.invoice.updateMany({ where: { contractId, jobId: null }, data: { jobId: job.id } });
  await db.financingLoan.updateMany({ where: { quoteId: c.quoteId, jobId: null }, data: { jobId: job.id } });
  return job;
}

/**
 * The rep picks the install date with the customer. This books the install on the calendar for the project (already in
 * production since the deposit came in; made here if it isn't there yet).
 * Picking again moves the install to the new day.
 */
export async function scheduleInstall(contractId: string, day: string, userId: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Pick the install date.");
  const startAt = new Date(`${day}T07:00:00-07:00`), endAt = new Date(`${day}T15:00:00-07:00`);
  if (startAt.getTime() < Date.now() - 86_400_000) throw new Error("The install date is in the past.");
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  const r = await contractReadiness(contractId);
  if (!r.signed) throw new Error("The contract has to be signed first.");
  if (!r.depositOk) throw new Error(c.depositWaiver === "pending" ? "A manager has to approve going ahead without the deposit first." : "Record the deposit first.");
  if (!r.financingOk) throw new Error("GoodLeap financing has to be approved first.");
  if (!c.opportunityId) throw new Error("This contract isn't linked to a sales deal.");
  // David (2026-11-30): no install date until the job site photos are in. Moving the date later doesn't ask again.
  if (!c.installAt) {
    const gate = await installPhotoGate(c.customerId, c.quoteId);
    if (!gate.ok) throw new Error(gateMessage(gate) ?? "Add the job site photos first.");
  }
  const job = await winSignedDeal(contractId, `install date picked on contract #${c.number}`, userId);
  if (!job) throw new Error("The project couldn't be created. Check the deal's stage in the sales pipeline.");
  const label = startAt.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "long", month: "long", day: "numeric", year: "numeric" });
  const existing = await db.visit.findFirst({ where: { jobId: job.id, title: { startsWith: "Install" }, completedAt: null }, orderBy: { createdAt: "asc" } });
  if (existing) await db.visit.update({ where: { id: existing.id }, data: { startAt, endAt, status: "upcoming" } });
  else await db.visit.create({ data: { jobId: job.id, title: `Install: ${job.title ?? c.title}`, status: "upcoming", startAt, endAt, instructions: `Install date picked with the customer at signing (contract #${c.number}).` } });
  await db.job.update({ where: { id: job.id }, data: { startAt, endAt: job.endAt && job.endAt > endAt ? job.endAt : endAt } });
  await db.contract.update({ where: { id: contractId }, data: { installAt: startAt } });
  await db.activity.create({ data: { type: "visit_scheduled", body: `Install ${c.installAt ? "moved to" : "scheduled for"} ${label}`, customerId: c.customerId, opportunityId: c.opportunityId, jobId: job.id, userId } });
  await audit(userId, "contract", contractId, "install_scheduled", { day, jobId: job.id });
  // "Your install is scheduled" text/email (Settings > Project checklist > Customer updates).
  await autoSendUpdates(job.id, userId);
  // The celebration card in #show-me-the-money shows the install date now.
  await refreshSaleCard(contractId);
  return job;
}

/**
 * Voids a contract and undoes the sale around it, so the rep can start again with a new quote:
 * its invoices are voided (payments already recorded stay on record; refund them outside RyzeOS if needed), the project
 * moves to Cancelled with its upcoming visits cancelled, the quote is archived, and the deal goes back to Appointment Ran.
 */
export async function voidContract(contractId: string, reason: string, userId: string) {
  const c = await db.contract.update({ where: { id: contractId }, data: { status: "void", installAt: null } });
  await db.invoice.updateMany({ where: { contractId, status: { not: "void" } }, data: { status: "void", balance: 0 } });
  const job = await db.job.findFirst({ where: { OR: [{ quoteId: c.quoteId }, ...(c.opportunityId ? [{ opportunityId: c.opportunityId }] : [])] } });
  if (job) {
    const cancelled = await productionStage("cancelled").catch(() => null);
    if (cancelled) await db.job.update({ where: { id: job.id }, data: { stageId: cancelled.id, stageEnteredAt: new Date() } });
    await db.visit.updateMany({ where: { jobId: job.id, status: "upcoming" }, data: { status: "cancelled" } });
  }
  await db.quote.update({ where: { id: c.quoteId }, data: { status: "archived" } });
  if (c.opportunityId) await moveDeal(c.opportunityId, (await salesStage("appt_ran")).id, { userId, reason: `contract #${c.number} voided` });
  await db.activity.create({ data: { type: "contract_void", body: `Contract #${c.number} voided${reason ? `: ${reason}` : ""}. Its invoice was voided${job ? `, project #${job.number} was cancelled` : ""} and the deal went back to Appointment Ran.`,
    customerId: c.customerId, opportunityId: c.opportunityId, jobId: job?.id ?? null, userId } });
  await audit(userId, "contract", contractId, "void", { reason, jobId: job?.id ?? null });
  // Its celebration card in #show-me-the-money shows "Cancelled".
  await refreshSaleCard(contractId);
  // Off the pergola install board too.
  await import("./pergola").then((m) => m.cancelPergolaInstall(contractId, userId)).catch((e) => console.error("pergola cancel", e));
}

/** The rep asks to go ahead without the deposit (every deal, financed or not, normally puts 10% down). A manager decides. */
export async function requestDepositWaiver(contractId: string, reason: string, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") throw new Error("The contract has to be signed first.");
  if (!reason.trim()) throw new Error("Say why there's no deposit, so the manager can decide.");
  await db.contract.update({ where: { id: contractId }, data: { depositWaiver: "pending", depositWaiverReason: reason.trim().slice(0, 500), depositWaiverById: null } });
  await db.activity.create({ data: { type: "approval_needed", body: `No deposit on contract #${c.number}: manager approval needed (${reason.trim().slice(0, 200)})`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "deposit_waiver_requested", { reason });
  // Training practice customers: approved straight away, so the practice run can go on (nobody is asked).
  if ((await db.customer.findUnique({ where: { id: c.customerId }, select: { isTest: true } }))?.isTest) return decideDepositWaiver(contractId, true, userId);
  await alertDepositWaiverNeedsApproval(contractId, userId, reason).catch((e) => console.error("approval alert", e));
}

/** Manager approves (the deal moves on to Closed Won without a deposit) or rejects (the deposit is still due). */
export async function decideDepositWaiver(contractId: string, approve: boolean, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  await db.contract.update({ where: { id: contractId }, data: { depositWaiver: approve ? "approved" : "rejected", depositWaiverById: userId } });
  await db.activity.create({ data: { type: "approval", body: `Manager ${approve ? "approved going ahead without" : "declined skipping"} the deposit on contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, approve ? "deposit_waiver_approved" : "deposit_waiver_rejected");
  await alertDepositWaiverDecision(contractId, userId, approve).catch((e) => console.error("approval alert", e));
  if (approve) {
    await advanceIfReady(contractId, userId);
  }
}

/**
 * The rep takes back a "no deposit" request (David, 2026-12-01): the customer changed their mind and will pay the
 * deposit after all. Works whether the manager hasn't decided yet, declined, or already approved. The deposit is
 * due again, and a deal that hasn't had its install booked goes back to Deposit Pending until it's paid.
 */
export async function withdrawDepositWaiver(contractId: string, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (!c.depositWaiver) return;
  await db.contract.update({ where: { id: contractId }, data: { depositWaiver: null, depositWaiverReason: null, depositWaiverById: null } });
  await db.activity.create({ data: { type: "note", body: `No-deposit request on contract #${c.number} cancelled: the customer will pay the deposit ($${Number(c.depositAmount).toFixed(2)})`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "deposit_waiver_withdrawn", { was: c.depositWaiver, reason: c.depositWaiverReason });
  await refreshSaleCard(contractId);
  if (c.depositWaiver === "approved" && c.opportunityId && !c.installAt) {
    const r = await contractReadiness(contractId);
    const opp = await db.opportunity.findUnique({ where: { id: c.opportunityId }, include: { stage: true } });
    if (!r.depositOk && opp && !opp.stage.isWon && !opp.stage.isLost && opp.stage.key === "schedule_install")
      await moveDeal(c.opportunityId, (await salesStage("deposit_pending")).id, { userId, note: `contract #${c.number}: deposit due after all` });
  }
}

/** The deposit for a quote: its contract's, or the default percent of the total. GoodLeap finances the rest. */
export async function depositFor(quoteId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { total: true, contract: { select: { depositAmount: true, depositWaiver: true } } } });
  if (q.contract) return q.contract.depositWaiver === "approved" ? 0 : Number(q.contract.depositAmount);
  return r2((Number(q.total) * (await getSetting("contracts.depositPercent"))) / 100);
}

/** Deposit % by how the customer pays: GoodLeap financing (10%) or card/check (50%), both set in Settings > Contracts. */
export async function depositPercentFor(method: string) {
  return Number(await getSetting(method === "financing" ? "contracts.depositPercent" : "contracts.cashDepositPercent"));
}

/** Whether the customer can still pick (or change) how they pay: before signing, or after it until money or a loan approval is in. */
export async function canChoosePayment(c: { id: string; status: string; financingApprovedAt: Date | null; depositWaiver?: string | null }) {
  if (["sent", "viewed", "draft"].includes(c.status)) return true;
  if (c.status !== "signed" || c.financingApprovedAt || c.depositWaiver === "approved") return false;
  return !(await db.payment.count({ where: { invoice: { contractId: c.id, status: { not: "void" } } } }));
}

/** The customer (or rep) picks how they'll pay; the deposit follows that choice. After signing, the deal moves on. */
export async function choosePaymentMethod(contractId: string, method: "cash" | "financing") {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (!(await canChoosePayment(c))) return c;
  const depositAmount = r2((Number(c.total) * (await depositPercentFor(method))) / 100);
  const u = await db.contract.update({ where: { id: contractId }, data: { paymentMethod: method, depositAmount, paymentChosenAt: new Date() } });
  if (u.status === "signed") {
    await db.activity.create({ data: { type: "note", body: `Customer chose ${method === "financing" ? "GoodLeap financing" : "to pay by card or check"} on contract #${u.number} (deposit $${depositAmount.toFixed(2)})`, customerId: u.customerId, opportunityId: u.opportunityId } });
    const note = `payment chosen on contract #${u.number}`;
    // Signing put the deal in Deposit Pending; picking financing means the lender comes first, one stage back.
    const opp = method === "financing" && u.opportunityId ? await db.opportunity.findUnique({ where: { id: u.opportunityId }, select: { stage: { select: { key: true } } } }) : null;
    if (u.opportunityId && opp?.stage.key === "deposit_pending") await moveDeal(u.opportunityId, (await salesStage("financing_pending")).id, { note });
    else await advanceDeal(u.opportunityId, method === "financing" ? "financing_pending" : "deposit_pending", note);
    await advanceIfReady(u.id, null);
  }
  return u;
}

/**
 * A rep switches a signed deal between card/check and GoodLeap financing (David, 2026-12-01), e.g. the customer
 * picked GoodLeap but now pays by card, or the other way round. The price stays the same (both use the contract
 * total); what changes is the deposit (cash 50% / financing 10%, from Settings > Contracts), whether GoodLeap
 * approval is needed, the GoodLeap fee in commissions and job profit (those read the contract's payment method),
 * and the invoice's wording. Money already collected stays on the invoice:
 *   - more than the new deposit (e.g. 50% paid, now financing): it all counts as the down payment, so the deposit
 *     on the contract becomes what was paid and GoodLeap finances the rest;
 *   - less (e.g. 10% paid, now cash): the difference is still owed before the install can be booked.
 * A manager's approved "no deposit" stays approved. Who switched it and when is logged on the contract.
 */
export async function switchPaymentMethod(contractId: string, method: "cash" | "financing", reason: string, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, include: { invoices: { where: { status: { not: "void" } }, select: { paid: true } } } });
  if (c.status !== "signed") throw new Error("Only a signed contract can be switched here. Before signing, the customer picks how they'll pay.");
  if (c.paymentMethod === method) return { changed: false as const };
  const paid = r2(c.invoices.reduce((s, i) => s + Number(i.paid), 0));
  const pct = await depositPercentFor(method);
  const standard = r2((Number(c.total) * pct) / 100);
  const depositAmount = Math.min(Math.max(standard, paid), Number(c.total));
  const was = { paymentMethod: c.paymentMethod, depositAmount: Number(c.depositAmount), financingApprovedAt: c.financingApprovedAt };
  await db.contract.update({ where: { id: contractId }, data: { paymentMethod: method, depositAmount, paymentChosenAt: c.paymentChosenAt ?? new Date(),
    // Cash deals need no GoodLeap approval; a switch to financing needs a fresh one (a GoodLeap loan that shows approved still counts).
    financingApprovedAt: null, financingLender: null } });
  const label = (m: string, from = false) => (m === "financing" ? `${from ? lenderName(c) : "GoodLeap"} financing` : "card/check");
  const owed = r2(Math.max(depositAmount - paid, 0));
  const money = c.depositWaiver === "approved" ? "a manager already approved no deposit"
    : paid > standard ? `$${paid.toFixed(2)} already paid counts as the down payment (the usual ${pct}% is $${standard.toFixed(2)})`
    : owed > 0 ? `deposit now $${depositAmount.toFixed(2)}${paid > 0 ? `, $${owed.toFixed(2)} more owed` : ""}`
    : `deposit $${depositAmount.toFixed(2)}, already paid`;
  await db.activity.create({ data: { type: "note", body: `Contract #${c.number} changed from ${label(c.paymentMethod, true)} to ${label(method)}: ${money}${reason ? `. Reason: ${reason}` : ""}`,
    customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "payment_method_changed", { from: was.paymentMethod, to: method, depositFrom: was.depositAmount, depositTo: depositAmount, paid, reason: reason || null,
    financingApprovedAtWas: was.financingApprovedAt });
  // Before the install is booked, put the deal at the stage that matches what's still needed (it can move back).
  const r = await contractReadiness(contractId);
  if (c.opportunityId && !c.installAt) {
    const opp = await db.opportunity.findUnique({ where: { id: c.opportunityId }, include: { stage: true } });
    // Nothing left to wait for: advanceIfReady below closes it.
    if (!r.ready && opp && !opp.stage.isWon && !opp.stage.isLost) {
      const key = method === "financing" && !r.financingOk ? "financing_pending" : "deposit_pending";
      await moveDeal(c.opportunityId, (await salesStage(key)).id, { userId, note: `contract #${c.number} switched to ${label(method)}` });
    }
  }
  await advanceIfReady(contractId, userId);
  return { changed: true as const, depositAmount, paid, owed };
}

/** The latest payment-type switch on a contract: who made it and when (for the contract page). */
export async function lastPaymentSwitch(contractId: string) {
  const a = await db.auditLog.findFirst({ where: { entity: "contract", entityId: contractId, action: "payment_method_changed" }, orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } });
  if (!a) return null;
  const ch = (a.changes ?? {}) as { from?: string; to?: string; reason?: string | null };
  return { at: a.createdAt, by: a.user?.name ?? "Someone", from: ch.from ?? "", to: ch.to ?? "", reason: ch.reason ?? null };
}
