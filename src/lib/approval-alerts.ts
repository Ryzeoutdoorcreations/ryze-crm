/**
 * Manager approvals a rep asks for (David, 2026-12-01): the Owner, Admins and Sales Managers each get it in their 🔔 inbox
 * and on their phone/iPad. When one of them decides, the rep hears back the same way.
 */
import "server-only";
import { db } from "./db";
import { approvers, notify } from "./notifications";

const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

async function quoteInfo(quoteId: string) {
  const q = await db.quote.findUnique({ where: { id: quoteId }, select: { number: true, createdById: true, customer: { select: { displayName: true, isTest: true } }, opportunity: { select: { ownerId: true } } } });
  // Training practice customers never alert managers.
  return q?.customer.isTest ? null : q;
}

async function who(userId: string) {
  return (await db.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name ?? "A rep";
}

/** A discount over the limit is waiting for a manager. */
export async function alertDiscountNeedsApproval(quoteId: string, requesterId: string, p: { amount: number; percent: number; limit: number }) {
  const q = await quoteInfo(quoteId);
  if (!q) return;
  await notify(await approvers(requesterId), "approval", {
    title: `🙋 Approval needed: discount for ${q.customer.displayName}`,
    body: `${await who(requesterId)} wants ${usd(p.amount)} off (${p.percent.toFixed(1)}%, over the ${p.limit}% limit) on quote #${q.number}.`,
    url: `/quotes/${quoteId}`, tag: `approve-discount-${quoteId}`,
  }, { alert: "approval_discount", actorId: requesterId });
}

/** A "sign today and save" offer over the limit is waiting for a manager. */
export async function alertIncentiveNeedsApproval(quoteId: string, requesterId: string, p: { amount: number; label: string }) {
  const q = await quoteInfo(quoteId);
  if (!q) return;
  await notify(await approvers(requesterId), "approval", {
    title: `🙋 Approval needed: savings offer for ${q.customer.displayName}`,
    body: `${await who(requesterId)} wants to offer "${p.label}" (${usd(p.amount)} off) on quote #${q.number}. That's over the discount limit.`,
    url: `/quotes/${quoteId}`, tag: `approve-incentive-${quoteId}`,
  }, { alert: "approval_incentive", actorId: requesterId });
}

/** The rep asked to go ahead without the deposit. */
export async function alertDepositWaiverNeedsApproval(contractId: string, requesterId: string, reason: string) {
  const c = await db.contract.findUnique({ where: { id: contractId }, select: { number: true, customer: { select: { displayName: true, isTest: true } } } });
  if (!c || c.customer.isTest) return;
  await notify(await approvers(requesterId), "approval", {
    title: `🙋 Approval needed: no deposit for ${c.customer.displayName}`,
    body: `${await who(requesterId)} asked to skip the deposit on contract #${c.number}: "${reason.trim().slice(0, 140)}"`,
    url: `/contracts/${contractId}`, tag: `approve-deposit-${contractId}`,
  }, { alert: "approval_deposit", actorId: requesterId });
}

/** A manager decided: tell the rep on the quote (not the manager who decided). */
export async function alertQuoteDecision(quoteId: string, deciderId: string, what: "discount" | "savings offer", approved: boolean) {
  const q = await quoteInfo(quoteId);
  const rep = q?.opportunity?.ownerId ?? q?.createdById;
  if (!q || !rep || rep === deciderId) return;
  await notify([rep], "approval_decision", {
    title: approved ? `✅ ${what === "discount" ? "Discount" : "Savings offer"} approved` : `❌ ${what === "discount" ? "Discount" : "Savings offer"} declined`,
    body: `${await who(deciderId)} ${approved ? "approved" : "declined"} the ${what} on quote #${q.number} for ${q.customer.displayName}.${approved ? " You can send it now." : ""}`,
    url: `/quotes/${quoteId}`, tag: `decided-${what}-${quoteId}`,
  }, { alert: "approval_decision" });
}

export async function alertDepositWaiverDecision(contractId: string, deciderId: string, approved: boolean) {
  const c = await db.contract.findUnique({ where: { id: contractId }, select: { number: true, createdById: true, customer: { select: { displayName: true, isTest: true } }, opportunity: { select: { ownerId: true } } } });
  if (c?.customer.isTest) return;
  const rep = c?.opportunity?.ownerId ?? c?.createdById;
  if (!c || !rep || rep === deciderId) return;
  await notify([rep], "approval_decision", {
    title: approved ? "✅ No-deposit approved" : "❌ No-deposit declined",
    body: `${await who(deciderId)} ${approved ? "approved going ahead without the deposit" : "declined skipping the deposit (it's still due)"} on contract #${c.number} for ${c.customer.displayName}.`,
    url: `/contracts/${contractId}`, tag: `decided-deposit-${contractId}`,
  }, { alert: "approval_decision" });
}
