import "server-only";
/**
 * What the AI assistant can look up. Every tool runs as the person asking: it is only offered when their role can
 * open that part of the CRM, and each query uses the same "own records only" filters the screens use, so the
 * assistant can never tell someone more than they could see by tapping around the app themselves.
 * Field Crew get their own install schedule and work orders only, with no money loaded from the database at all.
 */
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import type { getSession } from "../auth";
import { can, canSeeCosts } from "../permissions";
import { appointmentScope, customerScope, invoiceScope, jobScope, opportunityScope, quoteScope } from "../scope";
import { addDays, azMidnight, ymd } from "../day-map";
import { regionOf, REGION_NAMES } from "../geo";
import { companyTotals, leaderboard, PERIODS, repLabel, type Period } from "../leaderboard";
import { PROPERTY_ORDER } from "@/lib/properties";
import { logMiss, searchKnowledge } from "@/lib/onyx-knowledge";
import { canManageAcademy } from "@/lib/academy-server";
import { OBJECTIONS } from "@/lib/qualify";
import { pastMeetings, upcomingMeetings } from "@/lib/meetings";
import { meetingAccess, type Recap } from "@/lib/meetings-core";
import { REVENUE_PARTS, revenueLookup, revenuePartsFor, type RevenuePart } from "./revenue";
import { canSaveForEveryone, forgetMemory, MEMORY_MAX, saveMemory } from "./memory";
import { actionSchema, prepare, reason, findRep, findUser, type ActionCard } from "./actions";

export type AiSession = NonNullable<Awaited<ReturnType<typeof getSession>>>;

const TZ = "America/Phoenix";
const when = (d: Date | null | undefined) => (d ? d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null);
const day = (d: Date | null | undefined) => (d ? d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", year: "numeric" }) : null);
const money = (n: Prisma.Decimal | number | null | undefined) => (n == null ? null : Math.round(Number(n) * 100) / 100);
/** Jobber invoices are history: collected and closed in Jobber, never owed in RyzeOS. */
const JOBBER_NOTE = { fromJobber: "History only: collected and closed in Jobber, not owed in RyzeOS" };
const addr = (p?: { street1: string | null; city: string | null; state: string | null; zip: string | null } | null) =>
  p ? [p.street1, [p.city, p.state].filter(Boolean).join(", "), p.zip].filter(Boolean).join(", ") || null : null;
const contains = (q: string) => ({ contains: q, mode: "insensitive" as const });
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** Customers matching a name, phone, email or street. */
function customerSearch(q: string): Prisma.CustomerWhereInput {
  const digits = q.replace(/\D/g, "");
  return { OR: [
    { displayName: contains(q) }, { email: contains(q) }, { companyName: contains(q) },
    ...(digits.length >= 4 ? [{ phone: { contains: digits.slice(-10) } }, { phone2: { contains: digits.slice(-10) } }] : []),
    { properties: { some: { street1: contains(q) } } },
  ] };
}


/** "9:00" → "09:00". */
const hhmm = (t: string) => t.padStart(5, "0");

/** Builds the action, checks it as this person and hands back the confirm card. A refusal goes back to Onyx in plain words. */
async function propose(s: AiSession, build: () => Promise<unknown>) {
  try {
    const action = actionSchema.parse(await build());
    const card = await prepare(s, action);
    return { [CARD]: card, shownToPerson: card.lines, ...(card.warn ? { note: card.warn } : {}),
      next: "A confirm card is now on their screen. Nothing is saved yet: don't say it's done. Ask them, in one short sentence, to confirm (they can tap the button or say yes)." };
  } catch (e) {
    if (e instanceof z.ZodError) return { error: `Can't do that as asked: ${e.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ")}` };
    return { error: reason(e) };
  }
}
export const CARD = "__card";

type Tool = {
  def: Anthropic.Beta.BetaTool;
  input: z.ZodTypeAny;
  allowed: (s: AiSession) => boolean;
  run: (s: AiSession, input: never) => Promise<unknown>;
};

const tool = <S extends z.ZodTypeAny>(t: { name: string; description: string; schema: Record<string, unknown>; input: S; allowed: (s: AiSession) => boolean; run: (s: AiSession, input: z.infer<S>) => Promise<unknown> }): Tool => ({
  def: { name: t.name, description: t.description, input_schema: { type: "object", additionalProperties: false, ...t.schema } as Anthropic.Beta.BetaTool.InputSchema, eager_input_streaming: true },
  input: t.input, allowed: t.allowed, run: t.run as Tool["run"],
});

const TOOLS: Tool[] = [
  tool({
    name: "search_customers",
    description: "Find customers or leads by name, phone number, email or street address. Returns up to 10 matches with their id, which other tools take.",
    schema: { properties: { query: { type: "string", description: "Name, phone, email or street" } }, required: ["query"] },
    input: z.object({ query: z.string().min(1).max(100) }),
    allowed: (s) => can(s.perms, "customers") || can(s.perms, "leads"),
    run: async (s, { query }) => {
      const full = can(s.perms, "customers");
      const rows = await db.customer.findMany({
        where: { AND: [customerSearch(query.trim()), customerScope(s), { mergedIntoId: null, isTest: false }] },
        take: 10, orderBy: { updatedAt: "desc" },
        select: { id: true, displayName: true, phone: true, email: true, billingCity: true, archived: true,
          properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, city: true, state: true, zip: true } },
          opportunities: { where: opportunityScope(s), orderBy: { updatedAt: "desc" }, take: 1, select: { stage: { select: { name: true } }, owner: { select: { name: true } } } } },
      });
      return { matches: rows.map((c) => ({
        id: c.id, name: c.displayName, phone: c.phone, email: c.email, address: addr(c.properties[0]) ?? c.billingCity,
        latestDealStage: c.opportunities[0]?.stage.name ?? null, salesRep: c.opportunities[0]?.owner?.name ?? null,
        ...(full ? { link: `/customers/${c.id}` } : {}), ...(c.archived ? { archived: true } : {}),
      })) };
    },
  }),

  tool({
    name: "get_customer",
    description: "Everything about one customer that this person may see: contact info, addresses, deals, appointments, quotes, jobs, invoices and recent notes. Needs the id from search_customers.",
    schema: { properties: { customerId: { type: "string" } }, required: ["customerId"] },
    input: z.object({ customerId: z.string().min(1).max(40) }),
    allowed: (s) => can(s.perms, "customers"),
    run: async (s, { customerId }) => {
      const c = await db.customer.findFirst({ where: { id: customerId, ...customerScope(s) },
        select: { id: true, displayName: true, phone: true, email: true, notes: true, tags: true, createdAt: true,
          leadSource: { select: { name: true } }, assignedTo: { select: { name: true } },
          properties: { orderBy: PROPERTY_ORDER, select: { street1: true, city: true, state: true, zip: true } } } });
      if (!c) return { error: "No customer with that id that you can see." };
      const p = s.perms;
      const [deals, appts, quotes, jobs, invoices, notes] = await Promise.all([
        can(p, "pipeline") ? db.opportunity.findMany({ where: { customerId, ...opportunityScope(s) }, orderBy: { updatedAt: "desc" }, take: 5,
          select: { title: true, value: true, stageEnteredAt: true, nextActionAt: true, nextActionNote: true, lostReason: true, stage: { select: { name: true } }, owner: { select: { name: true } }, setter: { select: { name: true } }, leadSource: { select: { name: true } } } }) : null,
        can(p, "scheduling") ? db.appointment.findMany({ where: { customerId, ...appointmentScope(s) }, orderBy: { startAt: "desc" }, take: 5,
          select: { id: true, type: true, status: true, startAt: true, assignedTo: { select: { name: true } }, shadows: { select: { name: true } }, notes: true } }) : null,
        can(p, "quotes") ? db.quote.findMany({ where: { customerId }, orderBy: { updatedAt: "desc" }, take: 5,
          select: { id: true, number: true, title: true, status: true, total: true, discount: true, sentAt: true, approvedAt: true } }) : null,
        can(p, "production") || can(p, "financials") ? db.job.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 5,
          select: { id: true, number: true, title: true, contractValue: true, startAt: true, completedAt: true, stage: { select: { name: true } }, projectManager: { select: { name: true } } } }) : null,
        can(p, "financials") ? db.invoice.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 5,
          select: { id: true, jobberId: true, number: true, subject: true, status: true, total: true, paid: true, balance: true, dueAt: true } }) : null,
        db.activity.findMany({ where: { customerId, type: { in: ["note", "call", "text", "email", "contact_attempt"] } }, orderBy: { occurredAt: "desc" }, take: 8,
          select: { type: true, body: true, occurredAt: true, user: { select: { name: true } } } }),
      ]);
      return {
        customer: { name: c.displayName, phone: c.phone, email: c.email, addresses: c.properties.map(addr).filter(Boolean), leadSource: c.leadSource?.name, assignedRep: c.assignedTo?.name, tags: c.tags, notes: c.notes, customerSince: day(c.createdAt), link: `/customers/${c.id}` },
        deals: deals?.map((d) => ({ title: d.title, stage: d.stage.name, inStageSince: day(d.stageEnteredAt), value: money(d.value), rep: d.owner?.name, setter: d.setter?.name, source: d.leadSource?.name, nextAction: d.nextActionAt ? `${day(d.nextActionAt)} ${d.nextActionNote ?? ""}`.trim() : null, lostReason: d.lostReason })),
        appointments: appts?.map((a) => ({ appointmentId: a.id, when: when(a.startAt), type: a.type, status: a.status, rep: a.assignedTo?.name ?? "not assigned yet", shadowing: a.shadows.map((x) => x.name), notes: a.notes })),
        quotes: quotes?.map((q) => ({ number: q.number, title: q.title, status: q.status, total: money(q.total), discount: money(q.discount), sent: day(q.sentAt), approved: day(q.approvedAt), link: `/quotes/${q.id}` })),
        jobs: jobs?.map((j) => ({ number: j.number, title: j.title, stage: j.stage?.name, contractValue: money(j.contractValue), start: day(j.startAt), completed: day(j.completedAt), projectManager: j.projectManager?.name, ...(can(p, "production") ? { link: `/jobs/${j.id}` } : {}) })),
        invoices: invoices?.map((i) => ({ number: i.number, subject: i.subject, status: i.status, total: money(i.total), paid: money(i.paid), ...(i.jobberId ? JOBBER_NOTE : { balance: money(i.balance) }), due: day(i.dueAt), link: `/invoices/${i.id}` })),
        recentNotes: notes.map((n) => ({ when: when(n.occurredAt), type: n.type, by: n.user?.name, text: n.body?.slice(0, 400) })),
      };
    },
  }),

  tool({
    name: "list_appointments",
    description: "Appointments on the calendar between two dates (Arizona time), optionally for one sales rep, only the ones with no rep assigned yet, or only one area. " +
      "For a city or area question (\"Tucson appointments\", \"how many in the East Valley\") use area, never the address text: area covers every nearby town in it " +
      "(Tucson includes Marana, Oro Valley, Sahuarita, Vail, Green Valley, Catalina Foothills and more). count is the true total even when the list is cut short.",
    schema: { properties: {
      from: { type: "string", description: "First day, YYYY-MM-DD" }, to: { type: "string", description: "Last day, YYYY-MM-DD (inclusive)" },
      repName: { type: "string", description: "Only this rep's appointments (part of their name is fine)" },
      unassignedOnly: { type: "boolean", description: "Only appointments with no rep yet" },
      area: { type: "string", enum: [...REGION_NAMES, "Phoenix area"], description: "Only appointments in this area, by the job address (\"Phoenix area\" = West Valley + Phoenix / North + East Valley)" },
      salesOnly: { type: "boolean", description: "Only sales appointments (leave out installs, service and other kinds)" },
      includeCancelled: { type: "boolean", description: "Also list cancelled appointments (left out unless asked)" },
    }, required: ["from", "to"] },
    input: z.object({ from: dateStr, to: dateStr, repName: z.string().max(60).optional(), unassignedOnly: z.boolean().optional(),
      area: z.enum(["Phoenix area", ...REGION_NAMES]).optional(), salesOnly: z.boolean().optional(), includeCancelled: z.boolean().optional() }),
    allowed: (s) => can(s.perms, "scheduling"),
    run: async (s, { from, to, repName, unassignedOnly, area, salesOnly, includeCancelled }) => {
      const LIST = 60;
      const rows = await db.appointment.findMany({
        where: { AND: [appointmentScope(s), { startAt: { gte: azMidnight(from), lt: azMidnight(addDays(to, 1)) } },
          unassignedOnly ? { assignedToId: null } : {}, repName ? { OR: [{ assignedTo: { name: contains(repName) } }, { shadows: { some: { name: contains(repName) } } }] } : {},
          salesOnly ? { type: "sales" } : {}, includeCancelled ? {} : { status: { not: "cancelled" } }, { customer: { isTest: false } }] },
        orderBy: { startAt: "asc" }, take: 2000,
        select: { id: true, type: true, status: true, startAt: true, notes: true, assignedTo: { select: { name: true } }, shadows: { select: { name: true } },
          opportunity: { select: { property: { select: { street1: true, city: true, state: true, zip: true } } } },
          customer: { select: { id: true, displayName: true, phone: true, billingStreet1: true, billingCity: true, billingState: true, billingZip: true,
            properties: { take: 1, orderBy: PROPERTY_ORDER, select: { street1: true, city: true, state: true, zip: true } } } } },
      });
      // The job's address: the deal's property, else the customer's main address, else their billing address.
      const placed = rows.map((a) => {
        const c = a.customer, p = a.opportunity?.property ?? c.properties[0]
          ?? (c.billingStreet1 || c.billingCity || c.billingZip ? { street1: c.billingStreet1, city: c.billingCity, state: c.billingState, zip: c.billingZip } : null);
        return { a, p, region: p ? regionOf(p.city, p.zip) : null };
      });
      const PHX = ["West Valley", "Phoenix / North", "East Valley"];
      const hits = area ? placed.filter((x) => (area === "Phoenix area" ? PHX.includes(x.region ?? "") : x.region === area)) : placed;
      const byArea: Record<string, number> = {};
      for (const x of placed) byArea[x.region ?? "No address"] = (byArea[x.region ?? "No address"] ?? 0) + 1;
      return { count: hits.length, ...(hits.length > LIST ? { note: `Only the first ${LIST} are listed; count is the full total.` } : {}),
        ...(area ? {} : { countByArea: byArea }),
        appointments: hits.slice(0, LIST).map(({ a, p, region }) => ({ appointmentId: a.id, customerId: a.customer.id, when: when(a.startAt), type: a.type, status: a.status, rep: a.assignedTo?.name ?? "not assigned yet", shadowing: a.shadows.map((x) => x.name),
          customer: a.customer.displayName, phone: a.customer.phone, address: addr(p), area: region ?? "No address", notes: a.notes?.slice(0, 200),
          ...(can(s.perms, "customers") ? { link: `/customers/${a.customer.id}` } : {}) })) };
    },
  }),

  tool({
    name: "sales_pipeline",
    description: "Open sales deals: a count and dollar total for every stage, plus the deals in one stage or for one rep. Use staleOnly for deals stuck in their stage longer than the stage allows.",
    schema: { properties: {
      stage: { type: "string", description: "Stage name, e.g. 'Follow-Up' or 'Rehash'" },
      repName: { type: "string", description: "Only this rep's deals" },
      staleOnly: { type: "boolean" },
    } },
    input: z.object({ stage: z.string().max(60).optional(), repName: z.string().max(60).optional(), staleOnly: z.boolean().optional() }),
    allowed: (s) => can(s.perms, "pipeline"),
    run: async (s, { stage, repName, staleOnly }) => {
      const base: Prisma.OpportunityWhereInput = { AND: [opportunityScope(s), { customer: { isTest: false } }, repName ? { owner: { name: contains(repName) } } : {}] };
      const [stages, groups] = await Promise.all([
        db.pipelineStage.findMany({ where: { pipeline: "SALES" }, orderBy: { order: "asc" } }),
        db.opportunity.groupBy({ by: ["stageId"], where: base, _count: { _all: true }, _sum: { value: true } }),
      ]);
      const byStage = stages.map((st) => { const g = groups.find((x) => x.stageId === st.id); return { stage: st.name, deals: g?._count._all ?? 0, value: money(g?._sum.value ?? 0), closedStage: st.isWon || st.isLost }; });
      const picked = stage ? stages.find((st) => st.name.toLowerCase().includes(stage.toLowerCase())) : null;
      let deals = picked || staleOnly ? await db.opportunity.findMany({
        where: { AND: [base, picked ? { stageId: picked.id } : { stage: { isWon: false, isLost: false } }] }, orderBy: { stageEnteredAt: "asc" }, take: staleOnly ? 200 : 30,
        select: { title: true, value: true, stageEnteredAt: true, nextActionAt: true, stage: { select: { name: true, staleAfterDays: true } }, owner: { select: { name: true } }, customer: { select: { id: true, displayName: true } } },
      }) : [];
      if (staleOnly) deals = deals.filter((d) => d.stage.staleAfterDays != null && Date.now() - d.stageEnteredAt.getTime() > d.stage.staleAfterDays * 86_400_000).slice(0, 30);
      return { byStage, ...(stage && !picked ? { note: `No stage called "${stage}". Stages: ${stages.map((x) => x.name).join(", ")}` } : {}),
        deals: deals.map((d) => ({ customer: d.customer.displayName, title: d.title, stage: d.stage.name, value: money(d.value), rep: d.owner?.name ?? "none",
          daysInStage: Math.floor((Date.now() - d.stageEnteredAt.getTime()) / 86_400_000), nextAction: day(d.nextActionAt), link: `/customers/${d.customer.id}` })) };
    },
  }),

  tool({
    name: "list_quotes",
    description: "Recent quotes, optionally by status (draft, sent, viewed, approved, converted, changes_requested, lost) or customer name.",
    schema: { properties: { status: { type: "string" }, customerName: { type: "string" }, days: { type: "integer", description: "Only quotes updated in the last N days (default 30)" } } },
    input: z.object({ status: z.string().max(30).optional(), customerName: z.string().max(80).optional(), days: z.number().int().min(1).max(3650).optional() }),
    allowed: (s) => can(s.perms, "quotes"),
    run: async (s, { status, customerName, days }) => {
      const costs = canSeeCosts(s.perms);
      const rows = await db.quote.findMany({
        where: { AND: [quoteScope(s), { customer: { isTest: false } }, status ? { status } : {}, customerName ? { customer: { displayName: contains(customerName) } } : {},
          { updatedAt: { gte: new Date(Date.now() - (days ?? 30) * 86_400_000) } }] },
        orderBy: { updatedAt: "desc" }, take: 25,
        select: { id: true, number: true, title: true, status: true, total: true, discount: true, sentAt: true, viewedAt: true, approvedAt: true, approvedOptionId: true,
          customer: { select: { displayName: true } }, opportunity: { select: { owner: { select: { name: true } } } },
          // Costs are only read when this person may see them (managers); everyone else gets the customer price.
          options: costs ? { select: { id: true, selected: true, lineItems: { where: { isOptional: false }, select: { quantity: true, unitCost: true } } } } : { take: 0, select: { id: true, selected: true, lineItems: { take: 0, select: { quantity: true, unitCost: true } } } } },
      });
      return { count: rows.length, quotes: rows.map((q) => {
        let cost: number | undefined;
        if (costs) {
          const o = q.options.find((x) => x.id === q.approvedOptionId) ?? q.options.find((x) => x.selected) ?? q.options[0];
          cost = o ? Math.round(o.lineItems.reduce((a, l) => a + Number(l.quantity) * Number(l.unitCost), 0)) : undefined;
        }
        const total = Number(q.total);
        return { number: q.number, customer: q.customer.displayName, title: q.title, status: q.status, total: money(q.total), discount: money(q.discount), rep: q.opportunity?.owner?.name,
          sent: day(q.sentAt), viewed: day(q.viewedAt), approved: day(q.approvedAt), link: `/quotes/${q.id}`,
          ...(cost !== undefined ? { internalCost: cost, marginPercent: total ? Math.round(((total - cost) / total) * 1000) / 10 : null } : {}) };
      }) };
    },
  }),

  tool({
    name: "production_jobs",
    description: "Jobs in the production pipeline: a count for every stage, plus the jobs in one stage, for one customer, or managed by one project manager.",
    schema: { properties: { stage: { type: "string" }, customerName: { type: "string" }, projectManager: { type: "string" } } },
    input: z.object({ stage: z.string().max(60).optional(), customerName: z.string().max(80).optional(), projectManager: z.string().max(60).optional() }),
    allowed: (s) => can(s.perms, "production"),
    run: async (s, { stage, customerName, projectManager }) => {
      const base: Prisma.JobWhereInput = { AND: [jobScope(s), { customer: { isTest: false } }] };
      const [stages, groups] = await Promise.all([
        db.pipelineStage.findMany({ where: { pipeline: "PRODUCTION" }, orderBy: { order: "asc" } }),
        db.job.groupBy({ by: ["stageId"], where: base, _count: { _all: true } }),
      ]);
      const picked = stage ? stages.find((st) => st.name.toLowerCase().includes(stage.toLowerCase())) : null;
      const jobs = picked || customerName || projectManager ? await db.job.findMany({
        where: { AND: [base, picked ? { stageId: picked.id } : {}, customerName ? { customer: { displayName: contains(customerName) } } : {}, projectManager ? { projectManager: { name: contains(projectManager) } } : {}] },
        orderBy: { stageEnteredAt: "asc" }, take: 30,
        select: { id: true, number: true, title: true, contractValue: true, startAt: true, completedAt: true, stageEnteredAt: true, stage: { select: { name: true } },
          projectManager: { select: { name: true } }, customer: { select: { displayName: true } }, property: { select: { street1: true, city: true, state: true, zip: true } } },
      }) : [];
      return { byStage: stages.map((st) => ({ stage: st.name, jobs: groups.find((g) => g.stageId === st.id)?._count._all ?? 0 })),
        ...(stage && !picked ? { note: `No stage called "${stage}". Stages: ${stages.map((x) => x.name).join(", ")}` } : {}),
        jobs: jobs.map((j) => ({ number: j.number, customer: j.customer.displayName, title: j.title, stage: j.stage?.name, daysInStage: Math.floor((Date.now() - j.stageEnteredAt.getTime()) / 86_400_000),
          contractValue: money(j.contractValue), start: day(j.startAt), completed: day(j.completedAt), projectManager: j.projectManager?.name, address: addr(j.property), link: `/jobs/${j.id}` })) };
    },
  }),

  tool({
    name: "install_schedule",
    description: "Install and crew visits between two dates (Arizona time): who is going where, and the work order (items and quantities, colors picked). Field crew only ever see their own visits. For dollar values of installs use the revenue tool.",
    schema: { properties: { from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD (inclusive)" }, crewName: { type: "string" }, includeWorkOrder: { type: "boolean" } }, required: ["from", "to"] },
    input: z.object({ from: dateStr, to: dateStr, crewName: z.string().max(60).optional(), includeWorkOrder: z.boolean().optional() }),
    allowed: (s) => can(s.perms, "production") || (can(s.perms, "projects") && !!s.user.crewMember),
    run: async (s, { from, to, crewName, includeWorkOrder }) => {
      const crewOnly = !can(s.perms, "production");
      const mine = crewOnly ? s.user.crewMember?.id : null;
      if (crewOnly && !mine) return { error: "This login isn't linked to a crew name yet. Ask the office to link it in Settings, then Users." };
      const rows = await db.visit.findMany({
        where: { AND: [{ startAt: { gte: azMidnight(from), lt: azMidnight(addDays(to, 1)) } }, mine ? { assignments: { some: { crewMemberId: mine } } } : {},
          crewName && !crewOnly ? { assignments: { some: { crewMember: { name: contains(crewName) } } } } : {}] },
        orderBy: { startAt: "asc" }, take: 40,
        select: { title: true, status: true, startAt: true, allDay: true, completedAt: true, instructions: true, assignments: { select: { crewMember: { select: { name: true } } } },
          job: { select: { id: true, number: true, title: true, customer: { select: { displayName: true } }, property: { select: { street1: true, city: true, state: true, zip: true } },
            // Work order lines: names, quantities and picks only. Prices and costs are never selected here.
            quote: { select: { approvedOptionId: true, options: { select: { id: true, selected: true, lineItems: { where: { isOptional: false }, orderBy: { order: "asc" },
              select: { name: true, quantity: true, unit: true, selections: { select: { group: { select: { name: true } }, option: { select: { name: true } } } } } } } } } } } } },
      });
      return { count: rows.length, visits: rows.map((v) => {
        const q = v.job?.quote;
        const o = q?.options.find((x) => x.id === q.approvedOptionId) ?? q?.options.find((x) => x.selected) ?? q?.options[0];
        return { when: v.allDay ? day(v.startAt) : when(v.startAt), customer: v.job?.customer.displayName ?? v.title, job: v.job ? `#${v.job.number} ${v.job.title ?? ""}`.trim() : null,
          address: addr(v.job?.property), crew: v.assignments.map((a) => a.crewMember.name), done: !!v.completedAt, instructions: v.instructions,
          ...(includeWorkOrder && o ? { workOrder: o.lineItems.map((l) => ({ item: l.name, qty: `${Number(l.quantity)} ${l.unit.toLowerCase()}`, picks: l.selections.map((x) => `${x.group.name}: ${x.option?.name ?? "not chosen yet"}`) })) } : {}),
          ...(crewOnly ? { link: "/crew" } : v.job ? { link: `/jobs/${v.job.id}` } : {}) };
      }) };
    },
  }),

  tool({
    name: "list_invoices",
    description: "Invoices and what's owed: optionally by status (draft, sent, past_due, partial, paid, void) or customer name. Returns the total outstanding balance too. Invoices imported from Jobber are history collected in Jobber: they are never owed in RyzeOS and are left out of the balance.",
    schema: { properties: { status: { type: "string" }, customerName: { type: "string" } } },
    input: z.object({ status: z.string().max(20).optional(), customerName: z.string().max(80).optional() }),
    allowed: (s) => can(s.perms, "financials"),
    run: async (s, { status, customerName }) => {
      const where: Prisma.InvoiceWhereInput = { AND: [invoiceScope(s), { customer: { isTest: false } }, status ? { status } : { status: { not: "void" } }, customerName ? { customer: { displayName: contains(customerName) } } : {}] };
      const [rows, sum, owedHere] = await Promise.all([
        db.invoice.findMany({ where, orderBy: { updatedAt: "desc" }, take: 25, select: { id: true, jobberId: true, number: true, subject: true, status: true, total: true, paid: true, balance: true, dueAt: true, customer: { select: { displayName: true } } } }),
        db.invoice.aggregate({ where, _sum: { balance: true }, _count: { _all: true } }),
        db.invoice.aggregate({ where: { AND: [where, { jobberId: null }] }, _sum: { balance: true } }),
      ]);
      return { matching: sum._count._all, totalBalanceOwed: money(owedHere._sum.balance ?? 0),
        invoices: rows.map((i) => ({ number: i.number, customer: i.customer.displayName, subject: i.subject, status: i.status, total: money(i.total), paid: money(i.paid), ...(i.jobberId ? JOBBER_NOTE : { balance: money(i.balance) }), due: day(i.dueAt), link: `/invoices/${i.id}` })) };
    },
  }),

  tool({
    name: "sales_numbers",
    description: "Sales results for a period: the rep leaderboard (sits, sales, close rate, revenue) and, for people who can see the dashboard, the company's total sales.",
    schema: { properties: { period: { type: "string", enum: Object.keys(PERIODS) } }, required: ["period"] },
    input: z.object({ period: z.enum(Object.keys(PERIODS) as [Period, ...Period[]]) }),
    allowed: (s) => can(s.perms, "sales_performance") || can(s.perms, "dashboard"),
    run: async (s, { period }) => ({
      period: PERIODS[period],
      ...(can(s.perms, "sales_performance") ? { leaderboard: (await leaderboard(period)).map((r, i) => ({ rank: i + 1, rep: repLabel(r), sits: r.sits, sales: r.sales, closeRatePercent: r.closeRate, revenue: r.revenue, avgSale: Math.round(r.avgSale) })) } : {}),
      ...(can(s.perms, "dashboard") ? { company: await companyTotals(period) } : {}),
    }),
  }),

  tool({
    name: "revenue",
    description: "Dollar answers for any date range (Arizona time). Use it for every money question: \"what's the dollar value of installs this week\", \"how much did we sell this month\", \"how much did we collect today\", \"what's Mike sold this year\", \"how much is in the pipeline\", \"how much are we owed\". " +
      "Parts: installs (jobs with a crew visit in the range, each job once at its contract value, plus jobs whose install date is in the range with no crew visit yet), sold (signed contracts, by rep), collected (payments received, by method), invoiced, finished (jobs completed), " +
      "pipeline (open deal value today) and owed (unpaid balances today). Leave parts out to get everything this person can see. \"This week\" is Monday to Sunday; \"today\" is from and to the same day; \"this month\" is the 1st to today.",
    schema: { properties: {
      from: { type: "string", description: "First day, YYYY-MM-DD" }, to: { type: "string", description: "Last day, YYYY-MM-DD (inclusive)" },
      repName: { type: "string", description: "Only this sales rep's deals (part of their name is fine)" },
      parts: { type: "array", items: { type: "string", enum: [...REVENUE_PARTS] }, description: "Only these parts (faster). Leave out for all." },
    }, required: ["from", "to"] },
    input: z.object({ from: dateStr, to: dateStr, repName: z.string().max(60).optional(), parts: z.array(z.enum(REVENUE_PARTS as unknown as [RevenuePart, ...RevenuePart[]])).max(7).optional() }),
    allowed: (s) => revenuePartsFor(s).length > 0,
    run: (s, i) => revenueLookup(s, i),
  }),

  tool({
    name: "remember",
    description: "Save something this person wants you to remember in every future chat and voice session: a preference, a fact about them or the business, or how you should act from now on (\"remember…\", \"from now on…\", \"always…\", \"never…\", \"don't forget…\", \"keep in mind…\"). " +
      "Saves right away, no confirm card. Write it as one clear standalone sentence in their words, e.g. \"David wants revenue answers rounded to the nearest thousand.\" " +
      "If it replaces something already in memory, pass that memory's id in replaces. forEveryone (Owner/Admin only) makes it a standing instruction for the whole team's Onyx.",
    schema: { properties: { text: { type: "string" }, replaces: { type: "string", description: "Id of an older memory this one replaces (it gets deleted)" }, forEveryone: { type: "boolean" } }, required: ["text"] },
    input: z.object({ text: z.string().min(2).max(MEMORY_MAX), replaces: z.string().max(40).optional(), forEveryone: z.boolean().optional() }),
    allowed: () => true,
    run: async (s, { text, replaces, forEveryone }) => {
      if (forEveryone && !canSaveForEveryone(s)) return { error: "Only the Owner or an Admin can save something for everyone. Offer to remember it just for them." };
      const m = await saveMemory(s, text, !!forEveryone);
      if (replaces && replaces !== m.id) await forgetMemory(s, replaces);
      return { saved: true, id: m.id, forEveryone: m.forEveryone, next: "Tell them in a few words that you'll remember it. They can see or delete memories at /assistant/memory." };
    },
  }),
  tool({
    name: "forget",
    description: "Delete something from your memory when this person asks you to forget it or says it's no longer true. Pass the id shown next to it in your memory list.",
    schema: { properties: { id: { type: "string" } }, required: ["id"] },
    input: z.object({ id: z.string().min(1).max(40) }),
    allowed: () => true,
    run: async (s, { id }) => {
      const gone = await forgetMemory(s, id);
      return gone ? { forgotten: gone } : { error: "That isn't one of this person's memories (only the Owner or an Admin can remove a for-everyone one)." };
    },
  }),

  tool({
    name: "my_tasks",
    description: "This person's open tasks (to-dos), including overdue ones, with the customer each is about.",
    schema: { properties: {} },
    input: z.object({}),
    allowed: () => true,
    run: async (s) => {
      const rows = await db.task.findMany({ where: { completedAt: null, assignees: { some: { userId: s.user.id } } }, orderBy: { dueAt: "asc" }, take: 30,
        select: { title: true, notes: true, dueAt: true, hasTime: true, customer: { select: { id: true, displayName: true } } } });
      const today = ymd(new Date());
      return { tasks: rows.map((t) => ({ title: t.title, notes: t.notes?.slice(0, 200), due: t.hasTime ? when(t.dueAt) : day(t.dueAt), overdue: ymd(t.dueAt) < today,
        customer: t.customer?.displayName, ...(t.customer && can(s.perms, "customers") ? { link: `/customers/${t.customer.id}` } : {}) })) };
    },
  }),
  tool({
    name: "video_meetings",
    description: "The team's video meetings this person is on: coming up, or past ones with Onyx's recap (summary, decisions, action items, open questions). Use for \"when is the sales meeting\", \"what did we decide on Monday\", \"what came out of the production meeting\".",
    schema: { properties: { which: { type: "string", enum: ["upcoming", "past"] }, search: { type: "string", description: "Part of the meeting's name, optional" } }, required: ["which"] },
    input: z.object({ which: z.enum(["upcoming", "past"]), search: z.string().max(80).optional() }),
    allowed: () => true,
    run: async (s, i) => {
      if (i.which === "upcoming") return { meetings: (await upcomingMeetings(s)).filter((m) => !i.search || m.title.toLowerCase().includes(i.search.toLowerCase())).slice(0, 15)
        .map((m) => ({ title: m.title, when: when(m.startAt), onNow: m.status === "live", host: m.host.name, invited: m.invites.map((x) => x.user.name), agenda: m.agenda?.slice(0, 300), link: `/meetings/${m.id}` })) };
      const rows = (await pastMeetings(s, i.search ?? "")).slice(0, 8);
      const actions = await db.meetingAction.findMany({ where: { meetingId: { in: rows.map((m) => m.id) } }, orderBy: { order: "asc" } });
      const names = new Map((await db.user.findMany({ where: { id: { in: actions.flatMap((a) => a.assigneeIds) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
      return { meetings: rows.map((m) => {
        // Same rule as the meeting page: the host's unsent draft is only for the host and the Owner.
        const r = meetingAccess({ id: s.user.id, roleKey: s.user.role.key }, m).recap ? (m.recap as unknown as Recap | null) : null;
        return { title: m.title, when: when(m.startedAt ?? m.startAt), host: m.host.name, link: `/meetings/${m.id}`, ...(r ? { summary: r.summary, decisions: r.decisions, openQuestions: r.questions, recapSent: !!m.recapSentAt,
          actionItems: actions.filter((a) => a.meetingId === m.id).map((a) => ({ what: a.title, who: a.assigneeIds.map((p) => names.get(p)), due: a.dueDay })) } : { recap: "not available to this person yet" }) };
      }) };
    },
  }),
  tool({
    name: "knowledge",
    description: "Search what Onyx knows: Ryze Academy lessons (Ryze's own products, standards, install methods, warranties, sales process, objections, pricing rules, policies, and how-tos for every RyzeOS screen) plus the Onyx knowledge base of field facts about artificial turf, infill, pavers, travertine, gravel, rock, decomposed granite, base and compaction, drainage, walls, pergolas, BBQ islands, fire features, lighting, irrigation, desert plants, Arizona soil and climate, HOAs, competitors and the landscape industry. Use it for any product, install, industry, policy, process or 'how do I…' question before answering. Pass the question or a few keywords. Search again with other words if the first results don't answer it.",
    schema: { properties: { keywords: { type: "string", description: "What they asked, e.g. \"how hot does turf get\", \"gravel tons per square foot\", \"pavers vs concrete\", \"take deposit check\"" } }, required: ["keywords"] },
    input: z.object({ keywords: z.string().min(1).max(300) }),
    allowed: () => true,
    run: async (s, { keywords }) => {
      const hits = await searchKnowledge(s, keywords, 5);
      if (!hits.length) {
        await logMiss(s.user.id, keywords);
        return { found: false, note: "Nothing in Onyx's knowledge matches. Try other words once. If it's a general industry question, you may answer from general knowledge, saying it's general industry info and not a Ryze standard. Never invent Ryze-specific facts (Ryze products, specs, prices, warranties, install methods, policies); say you don't have that and suggest asking a manager." };
      }
      return { results: hits.map((h) => h.kind === "lesson"
        ? { from: h.approved ? "Ryze Academy lesson (Ryze standard)" : "Ryze Academy lesson, PENDING APPROVAL (draft, may change; say so)", title: h.title, course: h.course, link: `/academy/lesson/${h.id}`, text: h.text.slice(0, 2500) }
        : { from: h.source === "ryze" ? "Ryze fact (Ryze standard)" : `General industry knowledge (not a Ryze standard${h.reviewed ? "" : ", not yet reviewed by Ryze"})`, question: h.title, text: h.text.slice(0, 2500) }) };
    },
  }),
  tool({
    name: "report_gap",
    description: "Call this when you couldn't properly answer a product, install or industry question from the knowledge tool (nothing relevant, or the results didn't cover what they asked). It saves the question so an owner can teach Onyx the answer. Doesn't show anything to the person.",
    schema: { properties: { question: { type: "string", description: "The question as the person asked it" } }, required: ["question"] },
    input: z.object({ question: z.string().min(1).max(500) }),
    allowed: () => true,
    run: async (s, { question }) => { await logMiss(s.user.id, question); return { saved: true }; },
  }),

  // ───────── Actions on command: each only shows a confirm card. Nothing saves until the person confirms. ─────────
  tool({
    name: "propose_book_appointment",
    description: "Book a sales appointment for a customer who is already in RyzeOS (find their id with search_customers first). Shows the person a confirm card; nothing is saved until they confirm. Ask for anything missing (customer, day, time) before calling. Check the rep's calendar with list_appointments if they ask for a free time.",
    schema: { properties: {
      customerId: { type: "string" }, date: { type: "string", description: "YYYY-MM-DD (Arizona)" }, time: { type: "string", description: "24-hour HH:MM (Arizona), e.g. 14:30" },
      minutes: { type: "integer", description: "Length, default 90" }, repName: { type: "string", description: "Rep to assign (leave out for 'rep to be assigned')" },
      notes: { type: "string" }, leadSource: { type: "string", description: "Only if asked for one: Events, Google LSA, Meta, Website or Referral" },
    }, required: ["customerId", "date", "time"] },
    input: z.object({ customerId: z.string().min(1).max(40), date: dateStr, time: z.string().regex(/^\d{1,2}:\d{2}$/), minutes: z.number().int().min(15).max(480).optional(),
      repName: z.string().max(60).optional(), notes: z.string().max(1000).optional(), leadSource: z.string().max(60).optional() }),
    allowed: (s) => can(s.perms, "scheduling", "create"),
    run: (s, i) => propose(s, async () => ({ kind: "book_appointment", customerId: i.customerId, day: i.date, time: hhmm(i.time), minutes: i.minutes,
      repId: i.repName ? (await findRep(i.repName)).id : null, notes: i.notes, source: i.leadSource })),
  }),
  tool({
    name: "propose_move_appointment",
    description: "Move an appointment to a new day and/or time, and/or change its rep. Needs the appointmentId from list_appointments or get_customer. Shows a confirm card; nothing is saved until they confirm.",
    schema: { properties: {
      appointmentId: { type: "string" }, date: { type: "string", description: "New day YYYY-MM-DD (leave out to keep the day)" },
      time: { type: "string", description: "New 24-hour HH:MM (leave out to keep the time)" }, repName: { type: "string", description: "New rep, or \"none\" for no rep. Leave out to keep the rep." },
    }, required: ["appointmentId"] },
    input: z.object({ appointmentId: z.string().min(1).max(40), date: dateStr.optional(), time: z.string().regex(/^\d{1,2}:\d{2}$/).optional(), repName: z.string().max(60).optional() }),
    allowed: (s) => can(s.perms, "scheduling", "edit"),
    run: (s, i) => propose(s, async () => ({ kind: "move_appointment", appointmentId: i.appointmentId, day: i.date, time: i.time ? hhmm(i.time) : undefined,
      repId: i.repName === undefined ? undefined : /^(none|no rep|nobody|unassigned)$/i.test(i.repName.trim()) ? null : (await findRep(i.repName)).id })),
  }),
  tool({
    name: "propose_appointment_result",
    description: "Mark an appointment ran, no-show or cancelled. For a sales appointment that ran, also record the check-in: sold, or no sale with why. For no sale you need all of: were both decision makers there, the main objection, and the follow-up date (or none); ask for any you don't have (price quoted and 1-5 likelihood are optional). Shows a confirm card; nothing is saved until they confirm.",
    schema: { properties: {
      appointmentId: { type: "string" }, status: { type: "string", enum: ["ran", "no_show", "cancelled"] },
      outcome: { type: "string", enum: ["sold", "no_sale"], description: "Sales appointments that ran" },
      bothDecisionMakers: { type: "boolean" }, objection: { type: "string", enum: Object.keys(OBJECTIONS), description: Object.entries(OBJECTIONS).map(([k, v]) => `${k}: ${v}`).join("; ") },
      objectionNote: { type: "string", description: "Their words; required when objection is other" },
      followUpDate: { type: "string", description: "YYYY-MM-DD, or \"none\"" }, followUpTime: { type: "string", description: "24-hour HH:MM, optional" },
      priceQuoted: { type: "number" }, likelihood: { type: "integer", description: "1 (not happening) to 5 (very likely)" },
    }, required: ["appointmentId", "status"] },
    input: z.object({ appointmentId: z.string().min(1).max(40), status: z.enum(["ran", "no_show", "cancelled"]), outcome: z.enum(["sold", "no_sale"]).optional(),
      bothDecisionMakers: z.boolean().optional(), objection: z.string().max(20).optional(), objectionNote: z.string().max(500).optional(),
      followUpDate: z.string().max(10).optional(), followUpTime: z.string().regex(/^\d{1,2}:\d{2}$/).optional(), priceQuoted: z.number().min(0).optional(), likelihood: z.number().int().min(1).max(5).optional() }),
    allowed: (s) => can(s.perms, "scheduling", "edit"),
    run: (s, i) => propose(s, async () => ({ kind: "appointment_result", appointmentId: i.appointmentId, status: i.status,
      checkin: !i.outcome ? undefined : i.outcome === "sold" ? { outcome: "sold" } : { outcome: "no_sale", decisionMakers: i.bothDecisionMakers ?? null, objection: i.objection ?? null,
        objectionNote: i.objectionNote ?? null, followUpDay: i.followUpDate === undefined ? undefined : /^\d{4}-\d{2}-\d{2}$/.test(i.followUpDate) ? i.followUpDate : null,
        followUpTime: i.followUpTime ? hhmm(i.followUpTime) : null, priceQuoted: i.priceQuoted ?? null, likelihood: i.likelihood ?? null } })),
  }),
  tool({
    name: "propose_task",
    description: "Add a follow-up task (to-do) for this person, optionally about a customer and shared with teammates. Shows a confirm card; nothing is saved until they confirm.",
    schema: { properties: {
      title: { type: "string" }, date: { type: "string", description: "Due day YYYY-MM-DD" }, time: { type: "string", description: "24-hour HH:MM, optional" },
      notes: { type: "string" }, customerId: { type: "string", description: "From search_customers, if it's about a customer" },
      alsoFor: { type: "array", items: { type: "string" }, description: "Teammates' names to put on it too" },
    }, required: ["title", "date"] },
    input: z.object({ title: z.string().min(1).max(200), date: dateStr, time: z.string().regex(/^\d{1,2}:\d{2}$/).optional(), notes: z.string().max(1000).optional(),
      customerId: z.string().max(40).optional(), alsoFor: z.array(z.string().max(60)).max(10).optional() }),
    allowed: (s) => can(s.perms, "scheduling") || can(s.perms, "customers") || can(s.perms, "leads"),
    run: (s, i) => propose(s, async () => ({ kind: "add_task", title: i.title, day: i.date, time: i.time ? hhmm(i.time) : undefined, notes: i.notes, customerId: i.customerId || null,
      assigneeIds: await Promise.all((i.alsoFor ?? []).map(async (n) => (await findUser(n)).id)) })),
  }),
  tool({
    name: "propose_note",
    description: "Add a note to a customer's activity feed. Shows a confirm card; nothing is saved until they confirm.",
    schema: { properties: { customerId: { type: "string" }, text: { type: "string" } }, required: ["customerId", "text"] },
    input: z.object({ customerId: z.string().min(1).max(40), text: z.string().min(1).max(2000) }),
    allowed: (s) => can(s.perms, "customers", "edit"),
    run: (s, i) => propose(s, async () => ({ kind: "add_note", customerId: i.customerId, text: i.text })),
  }),
  tool({
    name: "propose_on_my_way",
    description: "Send the customer the \"On my way\" text/email for today's appointment, with an ETA of 15, 30, 45 or 60 minutes (round to the nearest). Needs the appointmentId. Shows a confirm card; nothing is sent until they confirm.",
    schema: { properties: { appointmentId: { type: "string" }, minutes: { type: "integer", enum: [15, 30, 45, 60] } }, required: ["appointmentId", "minutes"] },
    input: z.object({ appointmentId: z.string().min(1).max(40), minutes: z.number().int() }),
    allowed: (s) => can(s.perms, "scheduling", "edit"),
    run: (s, i) => propose(s, async () => ({ kind: "on_my_way", appointmentId: i.appointmentId, minutes: i.minutes })),
  }),
  tool({
    name: "propose_teach",
    description: "Owner/Admin only: save something they're teaching you (\"remember that…\", \"teach Onyx…\", \"from now on tell reps…\") to the Onyx knowledge base as a Ryze standard, so every rep's Onyx answers with it. Write it as the question a rep would ask plus a short, clear answer in their words. Shows a confirm card; nothing is saved until they confirm.",
    schema: { properties: {
      topic: { type: "string", enum: ["turf", "pavers", "gravel", "walls", "pergolas", "kitchens", "fire", "lighting", "irrigation", "plants", "arizona", "business"] },
      question: { type: "string" }, answer: { type: "string" }, keywords: { type: "string", description: "Other words reps might use" },
    }, required: ["topic", "question", "answer"] },
    input: z.object({ topic: z.string().max(20), question: z.string().min(3).max(300), answer: z.string().min(1).max(4000), keywords: z.string().max(300).optional() }),
    allowed: (s) => canManageAcademy(s.user.role.key),
    run: (s, i) => propose(s, async () => ({ kind: "teach_fact", topic: i.topic, question: i.question, answer: i.answer, keywords: i.keywords ?? "" })),
  }),
];

/** The tools this person's role can use, in a fixed order (keeps the prompt cache warm). */
export const toolsFor = (s: AiSession) => TOOLS.filter((t) => t.allowed(s));

/** Runs one tool call. Anything wrong comes back as an error the model can read and recover from. */
export async function runTool(s: AiSession, name: string, input: unknown): Promise<{ content: string; isError: boolean; card?: ActionCard }> {
  const t = toolsFor(s).find((x) => x.def.name === name);
  if (!t) return { content: "That lookup isn't available for this person's role.", isError: true };
  const parsed = t.input.safeParse(input);
  if (!parsed.success) return { content: `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`, isError: true };
  try {
    const out = await t.run(s, parsed.data as never);
    // A propose_* tool's confirm card goes to the screen, not to the model.
    if (out && typeof out === "object" && CARD in out) {
      const { [CARD]: card, ...rest } = out as Record<string, unknown>;
      return { content: JSON.stringify(rest), isError: false, card: card as ActionCard };
    }
    return { content: JSON.stringify(out).slice(0, 30_000), isError: !!(out && typeof out === "object" && "error" in out && name.startsWith("propose_")) };
  } catch (e) {
    console.error("AI tool failed", name, e);
    return { content: "The lookup failed. Try a narrower question.", isError: true };
  }
}

/** Human words for the "Looking up…" line while a tool runs. */
export const TOOL_LABELS: Record<string, string> = {
  search_customers: "Searching customers", get_customer: "Opening the customer", list_appointments: "Checking the calendar",
  sales_pipeline: "Checking the sales pipeline", list_quotes: "Looking at quotes", production_jobs: "Checking production",
  install_schedule: "Checking the install schedule", list_invoices: "Looking at invoices", sales_numbers: "Pulling sales numbers", revenue: "Adding up the money", remember: "Saving that to memory", forget: "Forgetting that", my_tasks: "Checking your tasks", video_meetings: "Checking meetings", knowledge: "Checking what I know", report_gap: "Making a note", propose_teach: "Getting it ready to save",
  propose_book_appointment: "Getting the booking ready", propose_move_appointment: "Getting the change ready", propose_appointment_result: "Getting it ready",
  propose_task: "Getting the task ready", propose_note: "Getting the note ready", propose_on_my_way: "Getting the message ready",
};
