import "server-only";
/**
 * AI Command Center, phase 1: rule checks (David 2026-12-18). Plain code finds the problems; no AI and no
 * notifications. Found problems are saved as BusinessAlert rows the Owner sees on the Command Center, and resolve
 * themselves when a later check no longer finds them. Nothing here changes a customer, job, invoice or any other record.
 */
import { db } from "../db";
import { profitRows, profitSelect } from "../reports";
import { buildBrief } from "../daily-brief";
import { getSetting } from "../settings";
import { audit } from "../audit";
import { discountRule, installNoPoRule, lowReviewRule, marginRule, pastDueRule, reconcile, untouchedLeadRule, type AlertCandidate } from "./core";

const DAY = 86_400_000;
const SENT = ["sent", "received", "will_call", "issue"];
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) || 0 : 0);

export async function findProblems(now = new Date()) {
  const notTest = { customer: { isTest: false } };
  const since60 = new Date(now.getTime() - 60 * DAY);
  const [floorT, cap, jobs, contracts, invoices, visits, brief, reviews] = await Promise.all([
    db.companyTarget.findUnique({ where: { key_userId: { key: "min_margin", userId: "" } } }),
    getSetting("commissions.maxConcessionPercent"),
    // Jobs sold in the last 60 days that aren't finished yet or finished recently: the ones a manager can still act on.
    db.job.findMany({ where: { jobberId: null, ...notTest, NOT: { stage: { is: { key: "cancelled" } } }, quote: { contract: { status: "signed", signedAt: { gte: since60 } } } }, select: profitSelect }),
    db.contract.findMany({ where: { status: "signed", signedAt: { gte: since60 }, ...notTest }, select: { id: true, number: true, scope: true, customerId: true, customer: { select: { displayName: true } } } }),
    db.invoice.findMany({ where: { jobberId: null, ...notTest, status: { notIn: ["void", "draft", "paid"] }, balance: { gt: 0 } }, select: { id: true, number: true, balance: true, dueAt: true, issuedAt: true, customer: { select: { displayName: true } } } }),
    db.visit.findMany({ where: { startAt: { gte: now, lt: new Date(now.getTime() + 3 * DAY) }, status: { not: "cancelled" }, job: { jobberId: null, ...notTest } },
      select: { startAt: true, job: { select: { id: true, number: true, customer: { select: { displayName: true } }, purchaseOrders: { where: { status: { not: "cancelled" } }, select: { status: true } } } } } }),
    buildBrief(now),
    db.review.findMany({ where: { reviewedAt: { gte: new Date(now.getTime() - 30 * DAY) }, rating: { lte: 3 } }, select: { id: true, rating: true, reviewerName: true, source: true, reviewedAt: true, customerId: true } }),
  ]);
  const floor = floorT?.value ?? Number(await getSetting("quotes.minMarginPercent"));
  const profit = await profitRows(jobs);
  const found: AlertCandidate[] = [
    ...marginRule(profit.map((p) => ({ id: p.id, number: p.number, customer: p.customer, price: p.price, profit: p.profit, margin: p.margin, estimate: p.notes.length > 0 })), floor),
    ...discountRule(contracts.map((c) => { const s = (c.scope ?? {}) as Record<string, unknown>;
      return { id: c.id, number: c.number, customer: c.customer.displayName, customerId: c.customerId, subtotal: num(s.subtotal), discount: num(s.discount) }; }), Number(cap)),
    ...pastDueRule(invoices.map((i) => ({ id: i.id, number: i.number, customer: i.customer.displayName, balance: Number(i.balance), dueAt: i.dueAt, issuedAt: i.issuedAt })), now),
    ...installNoPoRule(visits.filter((v) => v.job && v.startAt).map((v) => ({ jobId: v.job!.id, number: v.job!.number, customer: v.job!.customer.displayName, startAt: v.startAt!,
      poCount: v.job!.purchaseOrders.length, poSent: v.job!.purchaseOrders.some((p) => SENT.includes(p.status)) })), now),
    ...untouchedLeadRule(brief.untouched),
    ...lowReviewRule(reviews.map((r) => ({ id: r.id, rating: r.rating, reviewer: r.reviewerName, source: r.source, reviewedAt: r.reviewedAt, customerId: r.customerId })), now),
  ];
  return { found, rulesRun: ["margin_below_floor", "discount_over_cap", "invoice_past_due", "install_no_po", "lead_untouched", "low_review"] };
}

/** Run every rule and save what changed. Returns counts for the screen. */
export async function runChecks(userId: string | null, now = new Date()) {
  const { found, rulesRun } = await findProblems(now);
  const existing = await db.businessAlert.findMany({ select: { id: true, rule: true, subject: true, status: true } });
  const { upsert, resolve } = reconcile(existing, found, rulesRun);
  for (const a of upsert) {
    const { reopen, ...f } = a;
    await db.businessAlert.upsert({
      where: { rule_subject: { rule: f.rule, subject: f.subject } },
      create: { ...f, firstSeenAt: now, lastSeenAt: now },
      // A dismissed alert stays dismissed; a resolved one that comes back opens again.
      update: { severity: f.severity, title: f.title, detail: f.detail, link: f.link, lastSeenAt: now, ...(reopen ? { status: "open", resolvedAt: null, resolvedById: null } : {}) },
    });
  }
  if (resolve.length) await db.businessAlert.updateMany({ where: { id: { in: resolve } }, data: { status: "resolved", resolvedAt: now } });
  await audit(userId, "command_center", "checks", "run", { found: found.length, resolved: resolve.length });
  return { found: found.length, resolved: resolve.length };
}
