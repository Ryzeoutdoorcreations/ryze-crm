/**
 * Contracts: made from an approved quote, signed by the customer from a private link, then paid
 * with a deposit. Each step moves the sales deal on its own:
 *   contract sent → Contract Pending
 *   signed, paying cash → Deposit Pending      signed, GoodLeap financing → Financing Pending
 *   financing approved → Deposit Pending
 *   deposit recorded → Closed Won, which creates the project in the production pipeline.
 */
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { selectionsForLines, selectionText } from "./selections";
import { getSetting } from "./settings";
import { applyDiscount } from "./quote-math";
import { advanceDeal } from "./sales-flow";

export type ScopeItem = { name: string; description: string | null; quantity: number; unit: string; unitPrice: number; total: number };
export type Scope = { option: string; items: ScopeItem[]; subtotal: number; discount: number; total: number };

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

export async function createContractFromQuote(quoteId: string, opts: { paymentMethod: "cash" | "financing"; depositAmount?: number }, userId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, include: { contract: true, options: { include: { lineItems: { orderBy: { order: "asc" } } } } } });
  if (q.contract) return q.contract;
  if (!["approved", "converted"].includes(q.status)) throw new Error("The customer has to approve the quote first.");
  const option = q.options.find((o) => o.id === q.approvedOptionId) ?? q.options.find((o) => o.selected);
  if (!option) throw new Error("This quote has no approved option.");
  const sels = await selectionsForLines(option.lineItems);
  const items: ScopeItem[] = option.lineItems.filter((l) => !l.isOptional).map((l) => ({
    name: l.name, description: [l.description, selectionText(sels.get(l.id))].filter(Boolean).join("\n") || null, quantity: Number(l.quantity), unit: l.unit, unitPrice: Number(l.unitPrice), total: r2(Number(l.quantity) * Number(l.unitPrice)) }));
  const subtotal = r2(items.reduce((s, i) => s + i.total, 0));
  const { total } = applyDiscount(subtotal, Number(q.discount));
  const scope: Scope = { option: option.name, items, subtotal, discount: r2(subtotal - total), total };
  const [terms, depositPercent] = await Promise.all([getSetting("contracts.terms"), getSetting("contracts.depositPercent")]);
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
export async function sendContract(contractId: string, userId: string) {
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
  await advanceDeal(c.opportunityId, c.paymentMethod === "financing" ? "financing_pending" : "deposit_pending", `contract #${c.number} signed`);
  return c;
}

/** GoodLeap approved the loan: the deal waits for the deposit (or the funding) next. */
export async function markFinancingApproved(contractId: string, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") throw new Error("The contract has to be signed first.");
  await db.contract.update({ where: { id: contractId }, data: { financingApprovedAt: c.financingApprovedAt ?? new Date() } });
  await db.activity.create({ data: { type: "financing_approved", body: `Financing approved for contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "financing_approved");
  await advanceDeal(c.opportunityId, "deposit_pending", "financing approved", userId);
}

/**
 * Records the deposit as a paid deposit invoice. Once the contract is signed and a deposit is in, the
 * deal is Closed Won, its project is created, and the deposit invoice is attached to that project.
 */
export async function recordDeposit(contractId: string, p: { amount: number; method: string; reference?: string | null; receivedAt: Date }, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") throw new Error("The contract has to be signed before recording the deposit.");
  if (!(p.amount > 0)) throw new Error("Enter the deposit amount.");
  const invoice = await withNumber("invoice", (number) => db.invoice.create({ data: {
    number, subject: `Deposit for contract #${c.number}`, status: "paid", kind: "deposit", customerId: c.customerId, contractId: c.id,
    total: p.amount, paid: p.amount, balance: 0, issuedAt: p.receivedAt,
    payments: { create: { amount: p.amount, method: p.method, reference: p.reference || null, receivedAt: p.receivedAt } } } }));
  await db.activity.create({ data: { type: "payment", body: `Deposit of $${p.amount.toFixed(2)} received (${p.method}) for contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "invoice", invoice.id, "deposit_recorded", { contractId, amount: p.amount, method: p.method });
  const project = await advanceDeal(c.opportunityId, "closed_won", `deposit received on contract #${c.number}`, userId);
  const job = project ?? (c.opportunityId ? await db.job.findUnique({ where: { opportunityId: c.opportunityId } }) : null);
  if (job) await db.invoice.update({ where: { id: invoice.id }, data: { jobId: job.id } });
  return { invoice, job };
}

export async function voidContract(contractId: string, reason: string, userId: string) {
  const c = await db.contract.update({ where: { id: contractId }, data: { status: "void" } });
  await db.activity.create({ data: { type: "contract_void", body: `Contract #${c.number} voided${reason ? `: ${reason}` : ""}`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "void", { reason });
}

/** The rep asks to go ahead without the deposit (every deal, financed or not, normally puts 10% down). A manager decides. */
export async function requestDepositWaiver(contractId: string, reason: string, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  if (c.status !== "signed") throw new Error("The contract has to be signed first.");
  if (!reason.trim()) throw new Error("Say why there's no deposit, so the manager can decide.");
  await db.contract.update({ where: { id: contractId }, data: { depositWaiver: "pending", depositWaiverReason: reason.trim().slice(0, 500), depositWaiverById: null } });
  await db.activity.create({ data: { type: "approval_needed", body: `No deposit on contract #${c.number}: manager approval needed (${reason.trim().slice(0, 200)})`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, "deposit_waiver_requested", { reason });
}

/** Manager approves (the deal moves on to Closed Won without a deposit) or rejects (the deposit is still due). */
export async function decideDepositWaiver(contractId: string, approve: boolean, userId: string) {
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId } });
  await db.contract.update({ where: { id: contractId }, data: { depositWaiver: approve ? "approved" : "rejected", depositWaiverById: userId } });
  await db.activity.create({ data: { type: "approval", body: `Manager ${approve ? "approved going ahead without" : "declined skipping"} the deposit on contract #${c.number}`, customerId: c.customerId, opportunityId: c.opportunityId, userId } });
  await audit(userId, "contract", contractId, approve ? "deposit_waiver_approved" : "deposit_waiver_rejected");
  if (approve) await advanceDeal(c.opportunityId, "closed_won", `deposit waived by a manager on contract #${c.number}`, userId);
}

/** The deposit for a quote: its contract's, or the default percent of the total. GoodLeap finances the rest. */
export async function depositFor(quoteId: string) {
  const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { total: true, contract: { select: { depositAmount: true, depositWaiver: true } } } });
  if (q.contract) return q.contract.depositWaiver === "approved" ? 0 : Number(q.contract.depositAmount);
  return r2((Number(q.total) * (await getSetting("contracts.depositPercent"))) / 100);
}
