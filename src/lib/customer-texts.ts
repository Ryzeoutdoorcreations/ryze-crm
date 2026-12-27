/**
 * Two-way texting with customers through GoHighLevel (David, 2026-11-30: texting only goes through GoHighLevel; calls stay on
 * the rep's own phone). Every text is kept in TextMessage so each customer page shows the whole conversation.
 *
 * How texts get here:
 *  - Sent from RyzeOS: saved when sent (sendCustomerText).
 *  - Replies: GoHighLevel's "Customer Replied" workflow calls /api/public/highlevel/text, which reads the conversation back.
 *  - Anything else (texts sent in the GoHighLevel app or by its automations, or a missed reply): a check every 2 minutes
 *    (netlify/functions/sync-texts.mts), at most every 45 s while anyone has RyzeOS open (syncTextsSoon from the top-bar
 *    count), when the Texts inbox is opened, and whenever a conversation is opened.
 * Who sees what: anyone who can see the customer (a Sales Rep only their own); setters only leads (no job yet);
 * texts from unknown numbers go to office staff and managers.
 */
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { can, type PermissionMap } from "./permissions";
import { customerScope } from "./scope";
import { pushTo } from "./push";
import { notify } from "./notifications";
import { getSetting } from "./settings";
import { e164 } from "./phone";
import { ghlConversations, ghlMessages, ghlContactByPhone, ghlReady, ghlSendText, isSms, type GhlMessage } from "./highlevel";

type Session = { user: { id: string; role: { key: string; ownRecordsOnly: boolean } }; perms: PermissionMap };

// ── Who can see texts ──────────────────────────────────────────────────────────

/** The Texts inbox and conversations: anyone who works with customers or leads. Field Crew and brand ambassadors don't. */
export const textsAllowed = (p: PermissionMap) => can(p, "customers") || can(p, "leads") || can(p, "communications");
export const canSendTexts = (p: PermissionMap) => can(p, "customers", "edit") || can(p, "leads", "edit") || can(p, "communications", "create") || can(p, "production", "edit");
/** Texts from numbers RyzeOS doesn't know yet: office staff, owners, admins and sales managers. */
export const seesUnknownTexts = (p: PermissionMap) => can(p, "communications");

/** The customers whose texts this person can see. */
export function textCustomerScope(s: Session): Prisma.CustomerWhereInput {
  if (can(s.perms, "customers") || can(s.perms, "communications")) return customerScope(s);
  if (can(s.perms, "leads")) return { jobs: { none: {} } }; // setters: leads only
  return { id: "__none__" };
}
export async function assertTextCustomer(s: Session, customerId: string) {
  if (!textsAllowed(s.perms) || !(await db.customer.count({ where: { id: customerId, ...textCustomerScope(s) } }))) notFound();
}
/** Unread replies this person can see (the red count on the top bar). */
export async function unreadTexts(s: Session) {
  if (!textsAllowed(s.perms)) return 0;
  return db.textMessage.count({ where: { direction: "in", readAt: null,
    OR: [{ customer: { mergedIntoId: null, ...textCustomerScope(s) } }, ...(seesUnknownTexts(s.perms) ? [{ customerId: null }] : [])] } });
}

// ── Webhook key (no setup needed: made from AUTH_SECRET) ───────────────────────

export const highlevelKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-highlevel").digest("hex").slice(0, 32);
export function highlevelKeyOk(given: string | null) {
  const want = highlevelKey();
  if (!given || !process.env.AUTH_SECRET) return false;
  const a = Buffer.from(given), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ── Matching numbers to customers ──────────────────────────────────────────────

const last10 = (p: string) => p.replace(/\D/g, "").slice(-10);

/** The customer with this phone number (any formatting), most recently updated first. */
export async function customerIdByPhone(phone: string) {
  const d = last10(phone);
  if (d.length < 10) return null;
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT id FROM "Customer" WHERE "mergedIntoId" IS NULL AND "isTest" = false
    AND right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = ${d} ORDER BY "updatedAt" DESC LIMIT 1`;
  return rows[0]?.id ?? null;
}

/** Remembers the GoHighLevel contact on the customer (ignored if another customer already has it). */
export async function linkContact(customerId: string, contactId: string | null | undefined) {
  if (!contactId) return;
  await db.customer.updateMany({ where: { id: customerId, ghlContactId: null }, data: { ghlContactId: contactId } }).catch(() => {});
}

async function customerFor(contactId: string | null | undefined, phone: string) {
  if (contactId) {
    const c = await db.customer.findUnique({ where: { ghlContactId: contactId }, select: { id: true, mergedIntoId: true } });
    if (c) return c.mergedIntoId ?? c.id;
  }
  const id = await customerIdByPhone(phone);
  if (id) await linkContact(id, contactId);
  return id;
}

/** Texts from a number saved before it was a customer: attach them once the customer exists. */
export async function claimTexts(customerId: string, phone: string | null | undefined) {
  if (!phone || last10(phone).length < 10) return;
  const num = e164(phone);
  if (num) await db.textMessage.updateMany({ where: { customerId: null, phone: num }, data: { customerId } });
}

// ── Saving texts ───────────────────────────────────────────────────────────────

type Incoming = { ghlMessageId?: string | null; conversationId?: string | null; contactId?: string | null; phone: string; direction: "in" | "out";
  body: string; media?: string[]; status?: string | null; error?: string | null; sentAt: Date; userId?: string | null;
  /** Typed by someone on the team in GoHighLevel (not a workflow, campaign or API send): counts as a try on an open lead */ byPerson?: boolean };

export const STOP = /^\s*(stop|stopall|unsubscribe|cancel|end|quit)\s*[.!]?\s*$/i;
const START = /^\s*(start|unstop|yes start)\s*[.!]?\s*$/i;

/**
 * Saves one text (or updates its delivery status if we already have it). New replies from the last 30 minutes alert the team.
 * Returns true when it was new.
 */
export async function recordText(m: Incoming, opts: { alert?: boolean } = {}) {
  const phone = e164(m.phone) ?? m.phone;
  if (m.ghlMessageId) {
    const had = await db.textMessage.findUnique({ where: { ghlMessageId: m.ghlMessageId }, select: { id: true, status: true } });
    if (had) {
      if (m.status && m.status !== had.status) await db.textMessage.update({ where: { id: had.id }, data: { status: m.status, error: m.error ?? null } });
      return false;
    }
    // A reply saved straight from a webhook (no message id yet): give it its id instead of saving it twice.
    const twin = await db.textMessage.findFirst({ where: { ghlMessageId: null, phone, direction: m.direction, body: m.body,
      sentAt: { gte: new Date(m.sentAt.getTime() - 10 * 60_000), lte: new Date(m.sentAt.getTime() + 10 * 60_000) } } });
    if (twin) { await db.textMessage.update({ where: { id: twin.id }, data: { ghlMessageId: m.ghlMessageId, ghlConversationId: m.conversationId ?? undefined, status: m.status ?? twin.status } }); return false; }
  }
  const customerId = await customerFor(m.contactId, phone);
  const old = Date.now() - m.sentAt.getTime() > 2 * 3600_000; // history copied in: not "unread"
  const saved = await db.textMessage.create({ data: { customerId, phone, direction: m.direction, body: m.body, mediaUrls: m.media ?? [],
    status: m.status ?? (m.direction === "in" ? "received" : "sent"), error: m.error ?? null, ghlMessageId: m.ghlMessageId || null,
    ghlConversationId: m.conversationId ?? null, userId: m.userId ?? null, sentAt: m.sentAt, readAt: m.direction === "in" && !old ? null : m.direction === "in" ? m.sentAt : null } })
    .catch((e: { code?: string }) => { if (e.code === "P2002") return null; throw e; }); // the same text arriving twice at once
  if (!saved) return false;
  if (m.direction === "in" && customerId && !old) {
    if (STOP.test(m.body)) await db.customer.update({ where: { id: customerId }, data: { textOptOut: true } });
    else if (START.test(m.body)) await db.customer.update({ where: { id: customerId }, data: { textOptOut: false } });
  }
  // Someone texted a lead from GoHighLevel itself: that's a try too (src/lib/leads.ts). History copied in is left alone.
  if (m.direction === "out" && m.byPerson && customerId && !old) {
    const { countTextAsTry } = await import("./leads");
    await countTextAsTry(customerId, null, m.sentAt).catch((e) => console.error("text try failed", e));
  }
  if (opts.alert && m.direction === "in" && Date.now() - m.sentAt.getTime() < 30 * 60_000) await alertTextReceived(saved.id).catch((e) => console.error("text alert failed", e));
  return true;
}

const fromGhl = (g: GhlMessage, phone: string, contactId?: string | null): Incoming => ({
  ghlMessageId: g.id, conversationId: g.conversationId ?? null, contactId: g.contactId ?? contactId ?? null, phone,
  direction: g.direction === "inbound" ? "in" : "out", body: g.body ?? "", media: g.attachments ?? [],
  status: g.direction === "inbound" ? "received" : g.status ?? "sent", error: g.meta?.error ?? null,
  sentAt: g.dateAdded ? new Date(g.dateAdded) : new Date(),
  byPerson: g.direction !== "inbound" && !!g.userId && !/workflow|bulk|campaign|api|automation|trigger/i.test(g.source ?? ""),
});

/** Reads one GoHighLevel contact's texts into RyzeOS. Returns how many were new. */
export async function syncContactTexts(contactId: string, phone: string, opts: { alert?: boolean; limit?: number } = {}) {
  let added = 0;
  for (const conv of await ghlConversations({ contactId, limit: 5 })) {
    const msgs = (await ghlMessages(conv.id, opts.limit ?? 50)).filter(isSms);
    for (const g of msgs.reverse()) if (await recordText(fromGhl({ ...g, conversationId: g.conversationId ?? conv.id }, conv.phone || phone, contactId), opts)) added++;
  }
  return added;
}

/** Brings one customer's conversation up to date (opening it, or after a reply). Quietly does nothing if GoHighLevel can't be reached. */
export async function syncCustomerTexts(customerId: string, opts: { alert?: boolean } = {}) {
  if (!(await ghlReady())) return 0;
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { phone: true, ghlContactId: true } });
  if (!c?.phone) return 0;
  try {
    let contactId = c.ghlContactId;
    if (!contactId) {
      contactId = (await ghlContactByPhone(c.phone))?.id ?? null;
      if (!contactId) return 0;
      await linkContact(customerId, contactId);
    }
    return await syncContactTexts(contactId, c.phone, opts);
  } catch (e) { console.error("text sync failed", (e as Error).message); return 0; }
}

const CURSOR = "texts.syncCursor";
const STATUS = "texts.syncStatus";
const LOCK = "texts.syncLock";
/** The last check of GoHighLevel for new texts (shown on the Texts inbox and Settings > Integrations). */
export type TextSyncStatus = { at: number; ok: boolean; checked: number; added: number; error: string | null; via: string };

export async function textSyncStatus() {
  const [st, hook] = await Promise.all([db.setting.findUnique({ where: { key: STATUS } }), db.setting.findUnique({ where: { key: "texts.lastWebhook" } })]);
  return { sync: (st?.value ?? null) as TextSyncStatus | null, lastWebhook: hook ? Number(hook.value) || null : null };
}
export const noteTextWebhook = () => db.setting.upsert({ where: { key: "texts.lastWebhook" }, update: { value: Date.now() }, create: { key: "texts.lastWebhook", value: Date.now() } }).catch(() => {});

/** Claims the next check (at most one every `gapMs`, however many people have RyzeOS open). */
async function claimSync(gapMs: number) {
  const now = Date.now();
  const n = await db.$executeRaw`INSERT INTO "Setting" ("key", "value", "updatedAt") VALUES (${LOCK}, ${JSON.stringify(now)}::jsonb, now())
    ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = now()
    WHERE ("Setting"."value" #>> '{}')::bigint < ${String(now - gapMs)}::bigint`;
  return n > 0;
}

/**
 * Checks GoHighLevel for new texts unless someone checked in the last `gapMs`. Runs from the 2-minute timer, whenever
 * someone has RyzeOS open (the top bar's 30-second count), and when the Texts inbox is opened, so a customer's text shows
 * in the 📱 inbox within about a minute even if the GoHighLevel "Customer Replied" workflow or the timer isn't running.
 */
export async function syncTextsSoon(via: string, gapMs = 45_000) {
  if (!(await ghlReady())) return { added: 0, skipped: true };
  if (!(await claimSync(gapMs))) return { added: 0, skipped: true };
  try { return { ...(await syncRecentTexts(via)), skipped: false }; }
  catch (e) { console.error("text sync failed", (e as Error).message); return { added: 0, skipped: false }; }
}

/** Conversations with anything new since last time. Also sends the "nobody answered" reminders. */
export async function syncRecentTexts(via = "timer") {
  if (!(await ghlReady())) return { skipped: "GoHighLevel not connected" };
  const started = Date.now();
  const row = await db.setting.findUnique({ where: { key: CURSOR } });
  const since = row ? Number(row.value) : Date.now() - 2 * 3600_000;
  let newest = since, added = 0, checked = 0;
  const errors: string[] = [];
  const save = (ok: boolean, error: string | null) => {
    const value: TextSyncStatus = { at: Date.now(), ok, checked, added, error, via };
    return db.setting.upsert({ where: { key: STATUS }, update: { value }, create: { key: STATUS, value } }).catch(() => {});
  };
  let convs;
  try { convs = await ghlConversations({ limit: 30 }); }
  catch (e) { await save(false, (e as Error).message); throw e; }
  // Oldest first, moving the bookmark after each one: a slow run picks up where it stopped instead of starting over.
  const fresh = convs.map((c) => ({ c, at: typeof c.lastMessageDate === "string" ? Date.parse(c.lastMessageDate) : Number(c.lastMessageDate ?? 0) }))
    .filter((x) => x.at && x.at > since - 60_000) // a minute of overlap so nothing slips between runs
    .sort((a, b) => a.at - b.at);
  for (const { c: conv, at } of fresh) {
    if (Date.now() - started > 7_000) break; // stay well inside the web request's time limit
    checked++;
    try {
      if (conv.phone) {
        const msgs = (await ghlMessages(conv.id, 20)).filter(isSms);
        // One lookup for the whole conversation instead of one per text.
        const have = new Map((await db.textMessage.findMany({ where: { ghlMessageId: { in: msgs.map((g) => g.id).filter(Boolean) } }, select: { ghlMessageId: true, status: true } }))
          .map((r) => [r.ghlMessageId, r.status]));
        for (const g of msgs.reverse()) {
          if (have.has(g.id) && (g.direction === "inbound" || !g.status || g.status === have.get(g.id))) continue;
          if (await recordText(fromGhl({ ...g, conversationId: g.conversationId ?? conv.id }, conv.phone, conv.contactId), { alert: true })) added++;
        }
      }
      newest = Math.max(newest, at);
    } catch (e) { errors.push((e as Error).message); }
    await db.setting.upsert({ where: { key: CURSOR }, update: { value: newest }, create: { key: CURSOR, value: newest } });
  }
  await save(!errors.length, errors[0] ?? null);
  const reminded = await remindUnanswered();
  return { checked, added, reminded };
}

// ── Sending ────────────────────────────────────────────────────────────────────

/** Sends a text to a customer and saves it on their conversation. `practiceOk`: a practice customer standing in for the Owner's own phone (Carter's test). */
export async function sendCustomerText(customerId: string, body: string, userId: string | null, media?: string[], practiceOk = false) {
  const text = body.trim();
  if (!text && !media?.length) throw new Error("Type a message or add a picture.");
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { phone: true, displayName: true, ghlContactId: true, textOptOut: true, isTest: true } });
  if (c?.isTest && !practiceOk) throw new Error("This is a practice customer, so no text was sent.");
  if (!c?.phone) throw new Error("This customer has no phone number.");
  if (c.textOptOut) throw new Error(`${c.displayName} texted STOP, so texts to them are blocked. They can text START to Ryze's number to turn texts back on.`);
  const phone = e164(c.phone) ?? c.phone;
  if ((await ghlReady())) {
    let r;
    try { r = await ghlSendText(c.phone, text, c.displayName, c.ghlContactId, media); }
    catch (e) {
      const msg = (e as Error).message;
      if (/dnd|do not disturb|opted out|unsubscribed/i.test(msg)) await db.customer.update({ where: { id: customerId }, data: { textOptOut: true } });
      throw e;
    }
    await linkContact(customerId, r.contactId);
    return db.textMessage.create({ data: { customerId, phone, direction: "out", body: text, ...(media?.length ? { mediaUrls: media } : {}), status: "sent", ghlMessageId: r.id || null, ghlConversationId: r.conversationId, userId } });
  }
  throw new Error("Texting isn't connected yet. Add the HighLevel keys in Netlify (see Settings → Integrations).");
}

// ── Alerts ─────────────────────────────────────────────────────────────────────

const activeUsers = (where: Prisma.UserWhereInput) => db.user.findMany({ where: { active: true, deletedAt: null, ...where }, select: { id: true } }).then((r) => r.map((u) => u.id));

/**
 * Who hears about a reply: office staff always (they work the shared 📱 inbox like Jobber's, Ron 2026-12-09), plus the
 * customer's rep; a lead with no rep → setters; a customer with a job in progress → also the Production Manager.
 * No office staff → the owner.
 */
async function replyAudience(customerId: string | null) {
  if (!customerId) return activeUsers({ role: { key: "office" } }).then(async (ids) => ids.length ? ids : activeUsers({ role: { key: "owner" } }));
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { assignedToId: true,
    opportunities: { where: { ownerId: { not: null } }, orderBy: { updatedAt: "desc" }, take: 1, select: { ownerId: true } },
    appointments: { where: { assignedToId: { not: null } }, orderBy: { startAt: "desc" }, take: 1, select: { assignedToId: true } },
    jobs: { select: { stage: { select: { isWon: true, isLost: true } } } } } });
  if (!c) return [];
  const rep = c.assignedToId ?? c.opportunities[0]?.ownerId ?? c.appointments[0]?.assignedToId ?? null;
  const ids = new Set<string>(rep ? (await activeUsers({ id: rep })) : []);
  if (!rep && !c.jobs.length) for (const id of await activeUsers({ role: { key: "setter" } })) ids.add(id);
  if (c.jobs.some((j) => j.stage && !j.stage.isWon && !j.stage.isLost)) for (const id of await activeUsers({ role: { key: "production_manager" } })) ids.add(id);
  for (const id of await replyAudience(null)) ids.add(id);
  return [...ids];
}

const short = (t: string, n = 140) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
export const conversationUrl = (m: { customerId: string | null; phone: string }) => (m.customerId ? `/texts/${m.customerId}` : `/texts/number/${encodeURIComponent(m.phone)}`);

async function alertTextReceived(textId: string) {
  const m = await db.textMessage.findUnique({ where: { id: textId }, include: { customer: { select: { displayName: true } } } });
  if (!m) return;
  const ids = await replyAudience(m.customerId);
  const who = m.customer?.displayName ?? `Unknown number ${m.phone}`;
  await pushTo(ids, () => ({ title: `📱 Text from ${who}`, body: short(m.body || (m.mediaUrls.length ? "Sent a picture" : "New text")), url: conversationUrl(m), tag: `text-${m.customerId ?? m.phone}` }));
}

/**
 * A message the customer wrote in their portal. It lands on their Texts conversation like a text reply (unread, same
 * alerts and "nobody answered" reminders), marked "portal" so the team knows where it came from. The team answers by text.
 */
export async function recordPortalMessage(customerId: string, body: string) {
  const text = body.trim().slice(0, 2000);
  if (!text) throw new Error("Type a message.");
  // The same words from the same customer in the last 2 minutes is a double tap or a resend, not a new message.
  const dup = await db.textMessage.findFirst({ where: { customerId, direction: "in", status: "portal", body: text, sentAt: { gt: new Date(Date.now() - 2 * 60_000) } } });
  if (dup) return dup;
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { phone: true } });
  const saved = await db.textMessage.create({ data: { customerId, phone: e164(c.phone) ?? c.phone ?? "", direction: "in", body: text, status: "portal", sentAt: new Date() } });
  await alertTextReceived(saved.id).catch((e) => console.error("portal message alert failed", e));
  return saved;
}

/** A new lead from GoHighLevel: setters (office staff if there are no setters). */
export async function alertNewLead(customerId: string, source: string) {
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { displayName: true } });
  let ids = await activeUsers({ role: { key: "setter" } });
  if (!ids.length) ids = await replyAudience(null);
  await notify(ids, "lead", { title: `➕ New lead from ${source}`, body: `${c?.displayName ?? "New lead"} is waiting for a call.`, url: "/new-leads", tag: `lead-${customerId}` }, { alert: "lead_new" });
}

/** Business hours in Arizona: Monday to Saturday, 7 AM to 6 PM. */
function businessHours(d = new Date()) {
  const az = new Date(d.toLocaleString("en-US", { timeZone: "America/Phoenix" }));
  return az.getDay() !== 0 && az.getHours() >= 7 && az.getHours() < 18;
}

/** Replies nobody has answered for texts.reminderMinutes (default 30) during business hours: remind office staff once. */
async function remindUnanswered() {
  const minutes = Number(await getSetting("texts.reminderMinutes"));
  if (!minutes || !businessHours()) return 0;
  const waiting = await db.textMessage.findMany({ where: { direction: "in", remindedAt: null, customerId: { not: null },
    sentAt: { lt: new Date(Date.now() - minutes * 60_000), gt: new Date(Date.now() - 24 * 3600_000) } },
    include: { customer: { select: { displayName: true } } }, orderBy: { sentAt: "asc" }, take: 50 });
  const office = waiting.length ? await replyAudience(null) : [];
  let sent = 0;
  const seen = new Set<string>();
  for (const m of waiting) {
    await db.textMessage.update({ where: { id: m.id }, data: { remindedAt: new Date() } });
    if (seen.has(m.customerId!)) continue;
    seen.add(m.customerId!);
    const answered = await db.textMessage.count({ where: { customerId: m.customerId, direction: "out", sentAt: { gt: m.sentAt } } });
    if (answered) continue;
    await notify(office, "text_reminder", { title: `⏰ No answer yet: ${m.customer?.displayName ?? m.phone}`, body: `Texted ${minutes} min ago: "${short(m.body, 100)}"`, url: conversationUrl(m), tag: `text-remind-${m.customerId}` }, { alert: "text_unanswered" });
    sent++;
  }
  return sent;
}

/**
 * A customer's phone number changed: the old GoHighLevel link and texts from the old number no longer belong to them.
 * Those texts go back to "Unknown numbers" (or to whichever customer has that number), and texts already saved from the
 * new number move onto this customer.
 */
export async function phoneChanged(customerId: string, newPhone: string | null) {
  await db.customer.update({ where: { id: customerId }, data: { ghlContactId: null, textOptOut: false } });
  const keep = newPhone ? e164(newPhone) : null;
  const moved = await db.textMessage.findMany({ where: { customerId, ...(keep ? { phone: { not: keep } } : {}) }, select: { phone: true }, distinct: ["phone"] });
  for (const { phone } of moved) {
    const other = await customerIdByPhone(phone);
    await db.textMessage.updateMany({ where: { customerId, phone }, data: { customerId: other && other !== customerId ? other : null } });
  }
  if (keep) await claimTexts(customerId, keep);
}
