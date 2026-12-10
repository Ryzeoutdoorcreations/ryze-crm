/**
 * Sale celebrations (David, 2026-12-02): the moment a customer signs, RyzeOS posts a celebration card in the
 * #show-me-the-money channel in team Messages, so the whole team sees the win: the rep, the customer, revenue sold,
 * the discount given and (once the rep picks it) the install date. Everyone in the channel gets a phone notification.
 *
 * - One post per contract (ChatMessage.refKey "sale:<contractId>"). Picking or moving the install date updates the
 *   same card; voiding the contract marks it cancelled.
 * - The channel is made the first time. It's a private channel holding the office and sales team (everyone except
 *   Field Crew and event staff), so subcontractors never see revenue. Managers can add anyone else in channel details.
 * - Test customers are skipped. Settings > Sale celebrations turns it off (setting celebrations.enabled).
 * - Shows only revenue and discount, never cost or margin (sales reps can't see those).
 * - Since 2026-12-10 it also shows money collected, the funding source (GoodLeap/other lender, or card/check) and links to the
 *   quote. It updates in place on every payment step (payment picked, deposit/payment recorded, refund, void), with no new alert.
 */
import "server-only";
import { db } from "./db";
import { loadChannel, sendMessage, type ChatSession } from "./chat";
import { getSetting } from "./settings";
import type { PermissionMap } from "./permissions";
import { repPhotoUrl } from "./rep-profile";
import { SALE_CHANNEL, saleText, type SaleCard } from "./sale-card";
import { PROPERTY_ORDER } from "@/lib/properties";

/** Roles left out of the channel: subcontractor crews and hourly event staff. */
const LEFT_OUT = ["installer", "pergola_installer", "event_staff"];

const refKey = (contractId: string) => `sale:${contractId}`;
const r2 = (v: number) => Math.round(v * 100) / 100;

export async function celebrationsOn() {
  return Number(await getSetting("celebrations.enabled")) === 1;
}

/** The #show-me-the-money channel (made the first time), with everyone on the sales and office team in it. */
export async function saleChannel(createdById: string) {
  let ch = await db.chatChannel.findFirst({ where: { kind: "channel", name: SALE_CHANNEL, archivedAt: null }, select: { id: true } });
  if (!ch) {
    ch = await db.chatChannel.create({ data: { kind: "channel", name: SALE_CHANNEL, visibility: "private", createdById,
      description: "🎉 Every signed contract, the moment it's signed. Posted by RyzeOS." }, select: { id: true } });
  }
  // New hires join at the next sale. Someone who left the channel on purpose is added back: it's the team's scoreboard.
  const users = await db.user.findMany({ where: { active: true, deletedAt: null, role: { key: { notIn: LEFT_OUT } } }, select: { id: true } });
  await db.chatMember.createMany({ data: users.map((u) => ({ channelId: ch.id, userId: u.id, lastReadAt: new Date(0) })), skipDuplicates: true });
  return ch.id;
}

/** Arizona month that `d` falls in, as [start, end). */
function azMonth(d: Date) {
  const [y, m] = d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" }).split("-").map(Number);
  const start = new Date(`${y}-${String(m).padStart(2, "0")}-01T00:00:00-07:00`);
  const end = new Date(`${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-01T00:00:00-07:00`);
  return { start, end };
}

/** Everything the card shows, read fresh from the contract. */
async function buildCard(contractId: string): Promise<{ card: SaleCard; posterId: string | null; isTest: boolean } | null> {
  const c = await db.contract.findUnique({ where: { id: contractId }, select: {
    id: true, number: true, status: true, total: true, scope: true, title: true, paymentMethod: true, installAt: true, signedAt: true, createdById: true,
    quoteId: true, paymentChosenAt: true, financingLender: true, financingApprovedAt: true, depositAmount: true, depositWaiver: true,
    invoices: { where: { status: { not: "void" } }, select: { payments: { select: { amount: true, method: true } } } },
    customer: { select: { displayName: true, isTest: true, properties: { select: { city: true }, take: 1, orderBy: PROPERTY_ORDER } } },
    quote: { select: { property: { select: { city: true } } } },
    opportunity: { select: { owner: { select: { id: true, name: true, active: true, photoAt: true } } } } } });
  if (!c) return null;
  const rep = c.opportunity?.owner ?? null;
  const creator = !rep && c.createdById ? await db.user.findUnique({ where: { id: c.createdById }, select: { id: true, name: true, photoAt: true } }) : null;
  const seller = rep ?? creator;
  const scope = (c.scope ?? {}) as { option?: string; subtotal?: number; discount?: number };
  const discount = r2(Number(scope.discount ?? 0));
  const subtotal = Number(scope.subtotal ?? 0);
  const payments = c.invoices.flatMap((i) => i.payments);
  const collected = r2(payments.reduce((sum, p) => sum + Number(p.amount), 0));
  // How the money came in, by net amount per method (a refunded card payment drops out).
  const byMethod = new Map<string, number>();
  for (const p of payments) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + Number(p.amount));
  const paidWith = [...byMethod].filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]).map(([m]) => m);
  let repMonthSales = 1, repMonthRevenue = Number(c.total);
  if (rep) {
    const { start, end } = azMonth(c.signedAt ?? new Date());
    const month = await db.contract.aggregate({ _count: true, _sum: { total: true },
      where: { status: "signed", signedAt: { gte: start, lt: end }, customer: { isTest: false }, opportunity: { ownerId: rep.id } } });
    repMonthSales = Math.max(1, month._count);
    repMonthRevenue = Math.max(Number(c.total), Number(month._sum.total ?? 0));
  }
  const card: SaleCard = {
    type: "sale", contractId: c.id, contractNumber: c.number, repId: seller?.id ?? null, repName: seller?.name ?? "The Ryze team", repPhoto: seller ? repPhotoUrl(seller, false) : null,
    customerName: c.customer.displayName, city: c.quote.property?.city ?? c.customer.properties[0]?.city ?? null,
    what: c.title && !/^Quote #/.test(c.title) ? c.title : scope.option || null, revenue: Number(c.total), discount,
    discountPercent: subtotal > 0 ? Math.round((discount / subtotal) * 1000) / 10 : 0,
    paymentMethod: c.paymentMethod === "financing" ? "financing" : "cash", installAt: c.installAt?.toISOString() ?? null,
    quoteId: c.quoteId, paymentChosen: !!c.paymentChosenAt, lender: c.paymentMethod === "financing" ? c.financingLender ?? "GoodLeap" : null,
    financingApproved: !!c.financingApprovedAt, collected, deposit: Number(c.depositAmount), depositWaived: c.depositWaiver === "approved", paidWith,
    repMonthSales, repMonthRevenue, cancelled: c.status === "void" };
  // The post comes from the rep (their avatar on the card). With no rep on the deal, whoever made the contract, else the first owner.
  const posterId = seller?.id ?? (await db.user.findFirst({ where: { role: { key: "owner" }, active: true, deletedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id ?? null;
  return { card, posterId, isTest: c.customer.isTest };
}

/** Posts the celebration for a just-signed contract. Never throws: signing must never fail over a chat post. */
export async function celebrateSignedContract(contractId: string) {
  try {
    if (!(await celebrationsOn())) return;
    if (await db.chatMessage.findUnique({ where: { refKey: refKey(contractId) }, select: { id: true } })) return;
    const built = await buildCard(contractId);
    if (!built || built.isTest || !built.posterId || built.card.cancelled) return;
    const poster = await db.user.findUnique({ where: { id: built.posterId }, select: { id: true, name: true, role: { select: { key: true } } } });
    if (!poster) return;
    const channelId = await saleChannel(poster.id);
    // The rep is in the channel even if their role is normally left out, since it's their sale.
    await db.chatMember.createMany({ data: [{ channelId, userId: poster.id }], skipDuplicates: true });
    const ch = await loadChannel(channelId);
    if (!ch) return;
    const s: ChatSession = { user: { id: poster.id, name: poster.name, role: poster.role }, perms: {} as PermissionMap };
    await sendMessage(s, ch, saleText(built.card), [], { card: built.card, refKey: refKey(contractId) });
  } catch (e) {
    // P2002: two signings raced and the other one already posted.
    if ((e as { code?: string }).code !== "P2002") console.error("sale celebration failed", e);
  }
}

/** A payment on an invoice was recorded, refunded or removed, or the invoice voided: refresh the sale card of its contract, if any. */
export async function refreshSaleCardForInvoice(invoiceId: string) {
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, select: { contractId: true } }).catch(() => null);
  if (inv?.contractId) await refreshSaleCard(inv.contractId);
}

/** The install date was picked or moved, payment was picked or collected, or the contract was voided: refresh the card everyone already saw (no new alert). */
export async function refreshSaleCard(contractId: string) {
  try {
    const msg = await db.chatMessage.findUnique({ where: { refKey: refKey(contractId) }, select: { id: true, card: true, deletedAt: true } });
    if (!msg || msg.deletedAt) return;
    const built = await buildCard(contractId);
    if (!built) return;
    const old = msg.card as unknown as SaleCard | null;
    // Keep the month count from when it was posted, so an old card doesn't change its "3rd sale this month".
    const card: SaleCard = { ...built.card, repMonthSales: old?.repMonthSales ?? built.card.repMonthSales, repMonthRevenue: old?.repMonthRevenue ?? built.card.repMonthRevenue };
    // Nothing changed (the database keeps keys in its own order, so compare field by field).
    if (old && (Object.keys(card) as (keyof SaleCard)[]).every((k) => JSON.stringify(card[k] ?? null) === JSON.stringify(old[k] ?? null))) return;
    await db.chatMessage.update({ where: { id: msg.id }, data: { card: card as unknown as object, body: saleText(card), editedAt: new Date() } });
  } catch (e) {
    console.error("sale card refresh failed", e);
  }
}

/** A made-up card for the preview in Settings. */
export function sampleCard(repName: string, repId: string, repPhoto: string | null = null): SaleCard {
  return { type: "sale", contractId: "sample", contractNumber: 1042, repId, repName, repPhoto, customerName: "Jordan Rivera", city: "Gilbert",
    what: "Turf + paver patio", revenue: 24850, discount: 1250, discountPercent: 4.8, paymentMethod: "financing",
    paymentChosen: true, lender: "GoodLeap", financingApproved: true, collected: 2485, deposit: 2485, paidWith: ["card"],
    installAt: new Date(Date.now() + 12 * 86_400_000).toISOString(), repMonthSales: 3, repMonthRevenue: 61200, sample: true };
}
