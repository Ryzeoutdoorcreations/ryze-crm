/** Everything an invoice page shows, for the office (/invoices/[id]) and the customer (/i/[token]). */
import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import type { Scope } from "./contracts";

const include = {
  customer: { select: { id: true, displayName: true, phone: true, email: true, billingStreet1: true, billingCity: true, billingState: true, billingZip: true, isTest: true } },
  job: { select: { id: true, number: true, title: true, property: { select: { street1: true, city: true, state: true, zip: true } } } },
  contract: { select: { id: true, number: true, title: true, quoteId: true, scope: true, paymentMethod: true, financingLender: true, paymentChosenAt: true, depositAmount: true, depositWaiver: true,
    signedAt: true, signerName: true, publicToken: true, installAt: true, quote: { select: { property: { select: { street1: true, city: true, state: true, zip: true } } } } } },
  payments: { orderBy: { receivedAt: "asc" } },
} satisfies Prisma.InvoiceInclude;

export type InvoiceView = NonNullable<Awaited<ReturnType<typeof loadInvoice>>>;
export type DueRow = { label: string; note: string; amount: number; done: boolean };

export async function loadInvoice(where: Prisma.InvoiceWhereUniqueInput) {
  const inv = await db.invoice.findUnique({ where, include });
  if (!inv) return null;
  const ct = inv.contract;
  // Only the one job invoice made at signing ("project") carries the contract's whole scope and payment plan.
  const whole = inv.kind === "project";
  let scope = whole ? ((ct?.scope ?? null) as Scope | null) : null;
  // A standalone invoice made with items (customer page "New invoice") shows its own items as the work.
  if (!whole && !inv.jobberId) {
    const lines = await db.invoiceLineItem.findMany({ where: { invoiceId: inv.id }, orderBy: { order: "asc" } });
    if (lines.length) {
      const items = lines.map((l) => ({ name: l.name, description: l.description, quantity: Number(l.quantity), unit: "EACH", unitPrice: Number(l.unitPrice), total: Number(l.total) }));
      const sum = Math.round(items.reduce((t, l) => t + l.total, 0) * 100) / 100;
      scope = { option: "", items, subtotal: sum, discount: 0, total: sum };
    }
  }
  const p = ct?.quote.property ?? inv.job?.property ?? null;
  const site = p ? [p.street1, [p.city, [p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean).join(", ") : null;
  const c = inv.customer;
  const billTo = [c.billingStreet1, [c.billingCity, [c.billingState, c.billingZip].filter(Boolean).join(" ")].filter(Boolean).join(", ")].filter(Boolean).join(", ");

  // What's due when, for an invoice made from a contract. GoodLeap only pays after the job is complete and submitted
  // for funding, so its share is never counted as paid until the office records GoodLeap's payment.
  const rows: DueRow[] = [];
  if (ct && whole) {
    const financed = ct.paymentMethod === "financing";
    const depositDue = ct.depositWaiver === "approved" ? 0 : Number(ct.depositAmount);
    const glPaid = inv.payments.filter((x) => x.method === "goodleap" || x.method === "financing").reduce((s, x) => s + Number(x.amount), 0);
    const custPaid = Number(inv.paid) - glPaid;
    const rest = Math.max(Number(inv.total) - depositDue, 0);
    const loan = financed ? await db.financingLoan.findFirst({ where: { quoteId: ct.quoteId }, orderBy: { createdAt: "desc" }, select: { installCompleteAt: true } }) : null;
    const fmt = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", year: "numeric" });
    rows.push({ label: "Deposit, due at signing", amount: depositDue, done: depositDue <= 0 || custPaid >= depositDue - 0.005,
      note: depositDue <= 0 ? "Waived" : custPaid >= depositDue - 0.005 ? "Paid" : `${(depositDue - Math.max(custPaid, 0)).toLocaleString("en-US", { style: "currency", currency: "USD" })} due now` });
    if (financed) {
      const funded = rest > 0 && glPaid >= rest - 0.005;
      rows.push({ label: `${ct.financingLender || "GoodLeap"} financing`, amount: rest, done: funded,
        note: funded ? "Funded" : loan?.installCompleteAt ? `Submitted for funding ${fmt(loan.installCompleteAt)}` : `Paid by ${ct.financingLender || "GoodLeap"} after your project is complete` });
    } else {
      const paidRest = custPaid - depositDue >= rest - 0.005;
      rows.push({ label: "Balance, due when your project is complete", amount: rest, done: rest <= 0 || paidRest, note: paidRest ? "Paid" : "Due at completion" });
    }
  }
  return { ...inv, scope, site, billTo, rows, financed: ct?.paymentMethod === "financing" };
}

/** The customer's private link for an invoice (made the first time it's needed). */
export async function invoiceToken(invoiceId: string) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, select: { publicToken: true } });
  if (inv.publicToken) return inv.publicToken;
  const publicToken = randomBytes(18).toString("base64url");
  await db.invoice.update({ where: { id: invoiceId }, data: { publicToken } });
  return publicToken;
}
