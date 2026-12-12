/**
 * Follow-ups (/follow-ups), David 2026-12-11: one list of everyone who didn't close on the first visit and needs a nudge,
 * each with ✨ Text (Onyx drafts a personal follow-up, the person reads it and taps Send) and 📞 Call.
 *   1. Due today: follow-up tasks (scheduled follow-ups and no-sale check-in follow-ups) due today or overdue.
 *   2. Leads to follow up: the Lead pipeline's Follow up column (talked, call back later). Setters and the office.
 *   3. Deals to rehash: deals waiting on the customer (Appointment Ran, Quote Presented, Follow-Up, Rehash), oldest touch first.
 *   4. Old quotes to revive: quotes sent 3 weeks to 12 months ago that never closed, Jobber history included, biggest first.
 * Same scope as the rest of RyzeOS: Sales Reps only see their own clients; Leads need Leads, deals need the Sales pipeline.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { can, type PermissionMap } from "./permissions";
import { customerScope, opportunityScope } from "./scope";
import { decides, isFollowUp } from "./leads";
import { OBJECTIONS, LIKELIHOOD, type Objection } from "./qualify";
import { azMidnight, addDays } from "./day-map";

/** Sales stages where the deal is waiting on the customer, so a ✨ follow-up text fits. */
export const ONYX_TEXT_STAGES = ["appt_ran", "quote_presented", "follow_up", "rehash"];

const AZ = "America/Phoenix";
const DAY = 86_400_000;
type Session = { user: { id: string; role: { ownRecordsOnly: boolean } }; perms: PermissionMap };

export type QueueRow = {
  key: string; customerId: string; name: string; phone: string | null; city: string | null;
  /** What it is: "Follow-up text due 2:30 PM", "Rehash · 12 days since last touch" */
  why: string;
  /** Extra detail: objection, quote, qualifying */
  detail: string | null;
  /** Dollar value, when this person sees prices */
  value: number | null;
  late?: boolean;
  rep?: string | null;
  /** Days since anyone touched it */
  idle?: number | null;
};

const since = (d: Date | null | undefined) => (d ? Math.max(0, Math.floor((Date.now() - d.getTime()) / DAY)) : null);
const daysWord = (n: number | null) => (n == null ? "never touched" : n === 0 ? "touched today" : `${n} day${n === 1 ? "" : "s"} since last touch`);
const objectionText = (n: { objection: string | null; objectionNote: string | null } | null | undefined) =>
  n?.objection ? (n.objection === "other" ? n.objectionNote ?? "Other" : OBJECTIONS[n.objection as Objection] ?? n.objection) : null;

export async function followUpQueue(s: Session, opts: { mine: boolean }) {
  const now = new Date();
  const today = now.toLocaleDateString("en-CA", { timeZone: AZ });
  const dayEnd = azMidnight(addDays(today, 1));
  const own = s.user.role.ownRecordsOnly;
  const mine = own || opts.mine;
  const prices = can(s.perms, "quotes") || can(s.perms, "financials");
  const seesLeads = can(s.perms, "leads") && !own;
  const seesDeals = can(s.perms, "pipeline");
  const seesQuotes = seesDeals && can(s.perms, "quotes");
  const custScope = customerScope(s);
  const meOnDeal: Prisma.OpportunityWhereInput = mine ? { OR: [{ ownerId: s.user.id }, { customer: { assignedToId: s.user.id } }] } : {};

  const [tasks, leads, deals, quotes] = await Promise.all([
    // 1. Follow-ups due today or overdue (both kinds: scheduled follow-ups, and the no-sale check-in's "Follow up with …").
    db.task.findMany({ where: { completedAt: null, dueAt: { lt: dayEnd, gte: new Date(now.getTime() - 30 * DAY) }, customerId: { not: null },
      customer: { isTest: false, ...custScope },
      AND: [{ OR: [{ followUp: { not: null } }, { title: { startsWith: "Follow up with" } }] },
        ...(mine ? [{ OR: [{ assignees: { some: { userId: s.user.id } } }, { createdById: s.user.id, assignees: { none: {} } }] }] : [])] },
      orderBy: { dueAt: "asc" }, take: 40,
      select: { id: true, title: true, notes: true, dueAt: true, hasTime: true, followUp: true, assignees: { select: { user: { select: { name: true } } } }, createdBy: { select: { name: true } },
        customer: { select: { id: true, displayName: true, phone: true, billingCity: true } } } }),
    // 2. Lead pipeline Follow up column.
    seesLeads ? db.opportunity.findMany({ where: { stage: { key: "contact_attempted" }, customer: { isTest: false } }, orderBy: { createdAt: "desc" }, take: 300,
      select: { id: true, customerId: true, qualTimeline: true, leadSource: { select: { name: true } }, customer: { select: { displayName: true, phone: true, billingCity: true } },
        activities: { where: { type: { in: ["contact_attempt", "follow_up", "lead_moved"] } }, orderBy: { occurredAt: "desc" }, select: { type: true, body: true, occurredAt: true } } } }) : [],
    // 3. Deals waiting on the customer.
    seesDeals ? db.opportunity.findMany({ where: { stage: { key: { in: ONYX_TEXT_STAGES } }, customer: { isTest: false, archived: false }, AND: [opportunityScope(s), meOnDeal] },
      orderBy: { stageEnteredAt: "asc" }, take: 150,
      select: { id: true, customerId: true, value: true, nextActionAt: true, stage: { select: { name: true, key: true } }, owner: { select: { name: true } },
        customer: { select: { displayName: true, phone: true, billingCity: true } },
        // Last time a person did something (automatic stage moves, like the 72-hour Rehash move, don't count as a touch).
        activities: { where: { userId: { not: null } }, orderBy: { occurredAt: "desc" }, take: 1, select: { occurredAt: true } },
        noSaleReports: { where: { outcome: "no_sale" }, orderBy: { createdAt: "desc" }, take: 1, select: { objection: true, objectionNote: true, likelihood: true } },
        quotes: { where: { status: { notIn: ["archived"] } }, orderBy: { updatedAt: "desc" }, take: 1, select: { total: true, viewedAt: true } } } }) : [],
    // 4. Old quotes that never closed (Jobber history too): the customer has no sold deal and no job.
    seesQuotes ? db.quote.findMany({ where: { status: { in: ["sent", "viewed", "changes_requested", "lost"] }, sentAt: { gte: new Date(now.getTime() - 365 * DAY), lt: new Date(now.getTime() - 21 * DAY) },
      customer: { isTest: false, archived: false, mergedIntoId: null, phone: { not: null }, jobs: { none: {} }, opportunities: { none: { stage: { OR: [{ isWon: true }, { key: { in: ONYX_TEXT_STAGES } }] } } },
        AND: [custScope, ...(mine ? [{ OR: [{ assignedToId: s.user.id }, { opportunities: { some: { ownerId: s.user.id } } }] }] : [])] } },
      orderBy: { total: "desc" }, take: 60,
      select: { id: true, title: true, total: true, sentAt: true, status: true, customerId: true, customer: { select: { displayName: true, phone: true, billingCity: true } } } }) : [],
  ]);

  const due: QueueRow[] = tasks.map((t) => {
    const late = t.dueAt < azMidnight(today);
    const when = late ? `overdue since ${t.dueAt.toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric" })}`
      : t.hasTime ? `due ${t.dueAt.toLocaleTimeString("en-US", { timeZone: AZ, hour: "numeric", minute: "2-digit" })}` : "due today";
    const how = t.followUp === "call" ? "Follow-up call" : t.followUp === "visit" ? "Follow-up visit" : t.followUp === "text" ? "Follow-up text" : "Follow-up";
    return { key: `t-${t.id}`, customerId: t.customer!.id, name: t.customer!.displayName, phone: t.customer!.phone, city: t.customer!.billingCity,
      why: `${how} ${when}`, detail: t.notes, value: null, late, rep: t.assignees[0]?.user.name ?? t.createdBy.name };
  });

  const followLeads: QueueRow[] = leads.filter((o) => isFollowUp(decides(o.activities)))
    .map((o) => {
      const last = o.activities[0]?.occurredAt ?? null;
      const tries = o.activities.filter((a) => a.type === "contact_attempt").length;
      return { key: `l-${o.id}`, customerId: o.customerId, name: o.customer.displayName, phone: o.customer.phone, city: o.customer.billingCity,
        why: `Lead · ${daysWord(since(last))}`, detail: [o.leadSource?.name, `${tries} ${tries === 1 ? "try" : "tries"}`, o.activities[0]?.body].filter(Boolean).join(" · "),
        value: null, idle: since(last), late: (since(last) ?? 99) >= 3 };
    }).sort((a, b) => (b.idle ?? 999) - (a.idle ?? 999)).slice(0, 40);

  const dealRows: QueueRow[] = deals.map((o) => {
    const idle = since(o.activities[0]?.occurredAt);
    const n = o.noSaleReports[0];
    const q = o.quotes[0];
    return { key: `d-${o.id}`, customerId: o.customerId, name: o.customer.displayName, phone: o.customer.phone, city: o.customer.billingCity,
      why: `${o.stage.name} · ${daysWord(idle)}`,
      detail: [objectionText(n) ? `Objection: ${objectionText(n)}` : null, n?.likelihood ? LIKELIHOOD[n.likelihood as keyof typeof LIKELIHOOD] : null,
        q?.viewedAt ? `opened quote ${since(q.viewedAt) === 0 ? "today" : `${since(q.viewedAt)}d ago`}` : null].filter(Boolean).join(" · ") || null,
      value: prices ? Number(q?.total ?? o.value) || null : null, rep: o.owner?.name ?? null, idle,
      late: (o.nextActionAt && o.nextActionAt < now) || (idle ?? 99) >= 7, likelihood: n?.likelihood ?? 0 };
  })
    // Hottest first: how likely the rep thinks it still closes, then the ones nobody has touched the longest.
    .sort((a, b) => (b.likelihood - a.likelihood) || ((b.idle ?? 999) - (a.idle ?? 999))).slice(0, 60);

  const seen = new Set([...due, ...followLeads, ...dealRows].map((r) => r.customerId));
  const revive: QueueRow[] = [];
  for (const q of quotes) {
    if (seen.has(q.customerId)) continue;
    seen.add(q.customerId);
    const ago = since(q.sentAt);
    revive.push({ key: `q-${q.id}`, customerId: q.customerId, name: q.customer.displayName, phone: q.customer.phone, city: q.customer.billingCity,
      why: `Quote sent ${ago != null && ago >= 60 ? `${Math.round(ago / 30)} months` : `${ago} days`} ago${q.status === "lost" ? " · marked lost" : ""}`,
      detail: q.title, value: prices ? Number(q.total) || null : null });
    if (revive.length >= 25) break;
  }
  return { due, leads: followLeads, deals: dealRows, revive, seesLeads, seesDeals, seesQuotes };
}
