/**
 * Reps and the office can change how much to charge when collecting a card payment online (David 2026-12-16), e.g. a
 * bigger or smaller deposit than the contract's standard one. The customer's pay page is public, so the chosen amount
 * travels to it signed (HMAC of AUTH_SECRET), tied to the invoice, and good for 2 hours. Customers can't change it.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { can, type PermissionMap } from "./permissions";
import { customerScope, ownOnly } from "./scope";

const TTL = 2 * 3600_000;
const mac = (invoiceId: string, cents: number, exp: number) =>
  createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`ryze-pay-amount:${invoiceId}:${cents}:${exp}`).digest("hex").slice(0, 32);

/** Query values for the pay page: amt (cents), exp, sig. */
export function signAmount(invoiceId: string, amount: number) {
  const cents = Math.round(amount * 100), exp = Date.now() + TTL;
  return { amt: String(cents), exp: String(exp), sig: mac(invoiceId, cents, exp) };
}

/** The signed amount in dollars, or null if it's missing, tampered with or too old. */
export function checkAmount(invoiceId: string, p: { amt?: string | null; exp?: string | null; sig?: string | null }) {
  if (!process.env.AUTH_SECRET || !p.amt || !p.exp || !p.sig) return null;
  const cents = Number(p.amt), exp = Number(p.exp);
  if (!Number.isInteger(cents) || cents <= 0 || !(exp > Date.now()) || exp > Date.now() + TTL + 60_000) return null;
  const want = Buffer.from(mac(invoiceId, cents, exp)), got = Buffer.from(String(p.sig));
  return want.length === got.length && timingSafeEqual(want, got) ? cents / 100 : null;
}

/** "$1,234.50" / "1234.5" → 1234.5 (NaN when not a number or empty). */
export const parseMoney = (v: unknown) => {
  const t = String(v ?? "").replace(/[$,\s]/g, "");
  return t ? Number(t) : NaN;
};

type Who = { perms: PermissionMap; user: { id: string; role: { ownRecordsOnly: boolean } } };
/** Signed-in staff who may take payments on this invoice's customer (the same people who can record a deposit). */
export async function maySetAmount(s: Who | null, invoiceId: string) {
  if (!s || !can(s.perms, "financials", "create")) return false;
  if (!ownOnly(s)) return true;
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true } });
  return !!inv && (await db.customer.count({ where: { id: inv.customerId, ...customerScope(s) } })) > 0;
}
