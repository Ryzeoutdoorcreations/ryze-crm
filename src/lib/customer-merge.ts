/**
 * Merge duplicate customers / leads (Ron + David, 2026-12-12). The same person can come in twice: a GoHighLevel lead that also
 * came in as Meta, a lead form filled in twice, an events sign-up for someone already in Jobber history.
 *
 * Finding them: two customers are a "possible duplicate" when they share a phone number (main or 2nd, any formatting, last 10
 * digits), an email, or the same full name. Shown on Lead pipeline cards and on the customer page. "Not a duplicate" hides a
 * pair for good (Customer.notDuplicateOf, both sides).
 *
 * Merging: the person picks which record to keep. Everything on the other one moves over: addresses, sales deals, notes and
 * tries, appointments, quotes, contracts, jobs, invoices, payments (they're on the invoices), texts, photos, site drawings,
 * tasks, tags… Blank contact fields on the kept record are filled from the other (an extra phone becomes the 2nd phone).
 * If both have an open lead/sales deal, they become one: the one furthest along stays, and the other's tries, notes,
 * appointments and quotes move onto it. The other customer is not deleted: it stays as an archived record that points at the
 * kept one (mergedIntoId), so old links, GoHighLevel contacts and portal links still land on the right customer.
 * A copy of both records goes to the audit log (entity customer, action merge).
 *
 * Who: anyone who can edit customers or edit leads (setters), except "own records only" roles (Sales Reps). A setter can't
 * merge customers that have a contract, job or invoice; someone who can edit customers (office, admins) can.
 */
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { can, type PermissionMap } from "./permissions";

type Who = { user: { id: string; role: { ownRecordsOnly: boolean } }; perms: PermissionMap };

export const canMergeCustomers = (s: Who) => !s.user.role.ownRecordsOnly && (can(s.perms, "customers", "edit") || can(s.perms, "leads", "edit"));
/** Customers with money/work on them need someone who can edit customers, not just leads. */
export const canMergeWithWork = (s: Who) => !s.user.role.ownRecordsOnly && can(s.perms, "customers", "edit");

export type DupWhy = "phone" | "email" | "name";
export type DupMatch = { id: string; displayName: string; phone: string | null; email: string | null; city: string | null; createdAt: Date; archived: boolean; why: DupWhy[] };
export const WHY_LABEL: Record<DupWhy, string> = { phone: "same phone", email: "same email", name: "same name" };
export const whyText = (why: DupWhy[]) => why.map((w) => WHY_LABEL[w]).join(", ");

type Keys = { id: string; p1: string | null; p2: string | null; em: string | null; nm: string | null; full: boolean | null; notDuplicateOf: string[] };
/**
 * A customer's match values: last 10 digits of each phone, the email, the name squeezed to letters. Every live customer is
 * read for these, so they have to be cheap (speed check 2026-12-23, ~19,000 customers after the Jobber migration):
 * translate(x, translate(x, KEEP, ''), '') drops every character that isn't in KEEP, the same answer as a regular
 * expression for a fraction of the time.
 */
const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const P1 = Prisma.raw(`right(translate(phone, translate(phone, '0123456789', ''), ''), 10)`);
const P2 = Prisma.raw(`right(translate(phone2, translate(phone2, '0123456789', ''), ''), 10)`);
const EM = Prisma.raw(`lower(trim(email))`);
const NM = Prisma.raw(`lower(translate("displayName", translate("displayName", '${LETTERS}', ''), ''))`);
const KEYS = Prisma.sql`id, "notDuplicateOf", ${P1} AS p1, ${P2} AS p2, ${EM} AS em, ${NM} AS nm, position(' ' in trim("displayName")) > 0 AS "full"`;
const LIVE = Prisma.raw(`"mergedIntoId" IS NULL AND "isTest" = false`);
/** The values that count for matching: whole phone numbers, real emails, and first + last names (one word is too common). */
const keysOf = (k: Keys): [DupWhy, string][] => {
  const out: [DupWhy, string][] = [...new Set([k.p1, k.p2])].filter((p): p is string => p?.length === 10).map((p) => ["phone", p]);
  if (k.em && /[^]@[^]/.test(k.em)) out.push(["email", k.em]);
  if (k.full && k.nm && k.nm.length >= 6) out.push(["name", k.nm]);
  return out;
};

/**
 * Possible duplicates for each of these customers: every live customer who shares a phone, an email or a full name with them.
 * Pairs marked "Not a duplicate" skip.
 */
export async function duplicatesFor(customerIds: string[]): Promise<Map<string, DupMatch[]>> {
  const out = new Map<string, DupMatch[]>();
  const ids = [...new Set(customerIds)].filter(Boolean);
  if (!ids.length) return out;
  const wanted = await db.$queryRaw<Keys[]>`SELECT ${KEYS} FROM "Customer" WHERE id = ANY(${ids}) AND ${LIVE}`;
  const values: Record<DupWhy, Set<string>> = { phone: new Set(), email: new Set(), name: new Set() };
  for (const w of wanted) for (const [why, v] of keysOf(w)) values[why].add(v);
  const phones = [...values.phone], emails = [...values.email], names = [...values.name];
  if (!phones.length && !emails.length && !names.length) return out;
  const found = await db.$queryRaw<(Keys & Omit<DupMatch, "why">)[]>`
    SELECT ${KEYS}, "displayName", phone, email, "billingCity" AS city, "createdAt", archived FROM "Customer"
    WHERE ${LIVE} AND (${P1} = ANY(${phones}) OR ${P2} = ANY(${phones}) OR ${EM} = ANY(${emails}) OR ${NM} = ANY(${names}))`;
  const sharing = new Map<string, typeof found>();
  for (const f of found) for (const [why, v] of keysOf(f)) {
    const k = `${why}:${v}`, list = sharing.get(k);
    if (list) list.push(f); else sharing.set(k, [f]);
  }
  for (const w of wanted) {
    const hits = new Map<string, DupMatch>();
    // keysOf goes phone, email, name, so `why` comes out in that order.
    for (const [why, v] of keysOf(w)) for (const o of sharing.get(`${why}:${v}`) ?? []) {
      if (o.id === w.id || w.notDuplicateOf.includes(o.id) || o.notDuplicateOf.includes(w.id)) continue;
      const hit = hits.get(o.id);
      if (!hit) hits.set(o.id, { id: o.id, displayName: o.displayName, phone: o.phone, email: o.email, city: o.city, createdAt: o.createdAt, archived: o.archived, why: [why] });
      else if (!hit.why.includes(why)) hit.why.push(why);
    }
    if (hits.size) out.set(w.id, [...hits.values()]);
  }
  // Strongest first: phone + email + name, then phone, then email, then name only; archived ones last.
  const score = (m: DupMatch) => (m.archived ? 0 : 10) + (m.why.includes("phone") ? 4 : 0) + (m.why.includes("email") ? 2 : 0) + (m.why.includes("name") ? 1 : 0);
  for (const list of out.values()) list.sort((a, b) => score(b) - score(a) || a.createdAt.getTime() - b.createdAt.getTime());
  return out;
}

export async function duplicatesOf(customerId: string) {
  return (await duplicatesFor([customerId])).get(customerId) ?? [];
}

/** Live customers (archived too) already using any of these: for checking someone before they're added. */
export async function contactMatches(p: { phones: (string | null)[]; email: string | null; name: string | null }): Promise<DupMatch[]> {
  const mine = new Set(keysOf({ id: "", p1: p.phones[0] ?? null, p2: p.phones[1] ?? null, em: p.email, nm: (p.name ?? "").replace(/[^a-z]/gi, "").toLowerCase(),
    full: / /.test(p.name ?? ""), notDuplicateOf: [] }).map(([why, v]) => `${why}:${v}`));
  if (!mine.size) return [];
  const of = (why: DupWhy) => [...mine].filter((k) => k.startsWith(`${why}:`)).map((k) => k.slice(why.length + 1));
  const phones = of("phone");
  const found = await db.$queryRaw<(Keys & Omit<DupMatch, "why">)[]>`
    SELECT ${KEYS}, "displayName", phone, email, "billingCity" AS city, "createdAt", archived FROM "Customer"
    WHERE ${LIVE} AND (${P1} = ANY(${phones}) OR ${P2} = ANY(${phones}) OR ${EM} = ANY(${of("email")}) OR ${NM} = ANY(${of("name")}))`;
  return found.map((f) => ({ id: f.id, displayName: f.displayName, phone: f.phone, email: f.email, city: f.city, createdAt: f.createdAt, archived: f.archived,
    why: [...new Set(keysOf(f).filter(([why, v]) => mine.has(`${why}:${v}`)).map(([why]) => why))] }))
    .filter((f) => f.why.length).sort((a, b) => b.why.length - a.why.length || Number(a.archived) - Number(b.archived));
}

/** "Not a duplicate": this pair is never suggested again (both records remember it). */
export async function markNotDuplicate(aId: string, bId: string, userId: string) {
  if (aId === bId) return;
  await db.$transaction([
    db.$executeRaw`UPDATE "Customer" SET "notDuplicateOf" = array_append("notDuplicateOf", ${bId}) WHERE id = ${aId} AND NOT (${bId} = ANY("notDuplicateOf"))`,
    db.$executeRaw`UPDATE "Customer" SET "notDuplicateOf" = array_append("notDuplicateOf", ${aId}) WHERE id = ${bId} AND NOT (${aId} = ANY("notDuplicateOf"))`,
  ]);
  await audit(userId, "customer", aId, "not_duplicate", { other: bId });
}

const n = (v: unknown) => Number(v ?? 0);
const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** One side of the merge screen: the record and what's on it. */
export async function mergeSide(customerId: string) {
  const c = await db.customer.findUnique({ where: { id: customerId }, select: {
    id: true, displayName: true, firstName: true, lastName: true, phone: true, phone2: true, phone2Label: true, email: true,
    billingStreet1: true, billingCity: true, billingState: true, billingZip: true, tags: true, createdAt: true, archived: true, isTest: true,
    mergedIntoId: true, jobberId: true, gatewayCustomerId: true,
    leadSource: { select: { name: true } }, assignedTo: { select: { name: true } },
    opportunities: { orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, stage: { select: { name: true, isWon: true, isLost: true } } } },
    _count: { select: { properties: true, activities: true, appointments: true, quotes: true, contracts: true, jobs: true, invoices: true, texts: true, photos: true, tasks: true, siteDrawings: true, serviceCalls: true } },
  } });
  if (!c) return null;
  const tries = await db.activity.count({ where: { customerId, type: "contact_attempt" } });
  const notes = await db.activity.count({ where: { customerId, type: "note" } });
  const k = c._count;
  const has = [
    k.appointments && plural(k.appointments, "appointment"),
    k.quotes && plural(k.quotes, "quote"),
    k.contracts && plural(k.contracts, "contract"),
    k.jobs && plural(k.jobs, "job"),
    k.invoices && plural(k.invoices, "invoice"),
    tries && plural(tries, "try", "tries"),
    notes && plural(notes, "note"),
    k.texts && plural(k.texts, "text"),
    k.photos && plural(k.photos, "photo"),
    k.tasks && plural(k.tasks, "task"),
    k.siteDrawings && plural(k.siteDrawings, "site drawing"),
    k.serviceCalls && plural(k.serviceCalls, "service call"),
    k.properties > 1 && plural(k.properties, "address", "addresses"),
  ].filter(Boolean) as string[];
  const openDeal = c.opportunities.find((o) => !o.stage.isWon && !o.stage.isLost) ?? null;
  return { c, has, openDeal, hasWork: k.contracts + k.jobs + k.invoices > 0, weight: k.activities + k.appointments * 3 + k.quotes * 5 + k.jobs * 20 + k.invoices * 20 };
}
export type MergeSide = NonNullable<Awaited<ReturnType<typeof mergeSide>>>;

/** Which one to keep by default: the one with jobs/money/history, then the older record. */
export const suggestKeep = (a: MergeSide, b: MergeSide) =>
  a.weight !== b.weight ? (a.weight > b.weight ? a : b) : a.c.createdAt <= b.c.createdAt ? a : b;

/** Why these two can't be merged (null = they can). */
export function mergeBlock(keep: MergeSide, drop: MergeSide, mayWork: boolean): string | null {
  if (keep.c.id === drop.c.id) return "That's the same customer.";
  if (keep.c.mergedIntoId || drop.c.mergedIntoId) return "One of them was already merged into another customer.";
  if (keep.c.isTest !== drop.c.isTest) return "One of them is a training (practice) customer.";
  if (keep.c.gatewayCustomerId && drop.c.gatewayCustomerId && keep.c.gatewayCustomerId !== drop.c.gatewayCustomerId)
    return "Both have a card saved in the card gateway. Remove the saved card from the one you won't keep, then merge.";
  if (!mayWork && (keep.hasWork || drop.hasWork)) return "One of them has a contract, job or invoice. Ask the office or an admin to merge these.";
  return null;
}

const digits = (p?: string | null) => (p ?? "").replace(/\D/g, "").slice(-10);
const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim());

/** Merge `dropId` into `keepId`. Returns the kept customer's name and the merged one's. */
export async function mergeCustomers(keepId: string, dropId: string, userId: string, opts: { mayWork: boolean }) {
  const [keepSide, dropSide] = await Promise.all([mergeSide(keepId), mergeSide(dropId)]);
  if (!keepSide || !dropSide) throw new Error("One of those customers is gone. Refresh the page.");
  const block = mergeBlock(keepSide, dropSide, opts.mayWork);
  if (block) throw new Error(block);

  const [keep, drop] = await Promise.all([keepId, dropId].map((id) => db.customer.findUniqueOrThrow({ where: { id } })));
  const user = await db.user.findUnique({ where: { id: userId }, select: { name: true } });

  // Contact fields: the kept record wins; its blanks are filled from the other.
  const data: Prisma.CustomerUncheckedUpdateInput = {};
  for (const f of ["firstName", "lastName", "companyName", "email", "leadSourceId", "assignedToId", "customFields"] as const)
    if (blank(keep[f]) && !blank(drop[f])) (data as Record<string, unknown>)[f] = drop[f];
  if (blank(keep.billingStreet1) && blank(keep.billingCity) && (!blank(drop.billingStreet1) || !blank(drop.billingCity)))
    Object.assign(data, { billingStreet1: drop.billingStreet1, billingStreet2: drop.billingStreet2, billingCity: drop.billingCity, billingState: drop.billingState, billingZip: drop.billingZip });
  if (!keep.referredById && drop.referredById && drop.referredById !== keep.id) data.referredById = drop.referredById;
  // Phones: a number the kept record doesn't have becomes its main phone (if it has none) or its 2nd phone (if that's free).
  const have = new Set([digits(keep.phone), digits(keep.phone2)].filter(Boolean));
  const extra = [{ p: drop.phone, label: null as string | null }, { p: drop.phone2, label: drop.phone2Label }].filter((x) => digits(x.p) && !have.has(digits(x.p)));
  let mainPhone = keep.phone, phone2 = keep.phone2;
  for (const x of extra) {
    if (blank(mainPhone)) { mainPhone = x.p; data.phone = x.p; }
    else if (blank(phone2)) { phone2 = x.p; data.phone2 = x.p; data.phone2Label = x.label; }
  }
  const tags = [...new Set([...keep.tags, ...drop.tags])];
  if (tags.length !== keep.tags.length) data.tags = tags;
  if (!blank(drop.notes) && drop.notes !== keep.notes) data.notes = blank(keep.notes) ? drop.notes : `${keep.notes}\n\n${drop.notes}`;
  if (drop.textOptOut && !keep.textOptOut) data.textOptOut = true;
  if (drop.reviewOptOut && !keep.reviewOptOut) Object.assign(data, { reviewOptOut: true, reviewOptOutNote: drop.reviewOptOutNote, reviewOptOutAt: drop.reviewOptOutAt, reviewOptOutById: drop.reviewOptOutById });
  if (drop.portalSeenAt && (!keep.portalSeenAt || drop.portalSeenAt > keep.portalSeenAt)) data.portalSeenAt = drop.portalSeenAt;
  // One-per-customer ids move only when the kept record has none (cleared on the other first; they're unique).
  const moveIds: Prisma.CustomerUncheckedUpdateInput = {}, clearIds: Prisma.CustomerUncheckedUpdateInput = {};
  for (const f of ["jobberId", "ghlContactId", "gatewayCustomerId"] as const)
    if (keep[f] == null && drop[f] != null) { (moveIds as Record<string, unknown>)[f] = drop[f]; (clearIds as Record<string, unknown>)[f] = null; }

  // Open deals: if both have one, they become one deal (the one furthest along stays).
  const opps = await db.opportunity.findMany({ where: { customerId: { in: [keepId, dropId] }, stage: { isWon: false, isLost: false }, job: { is: null } },
    orderBy: { updatedAt: "desc" }, include: { stage: { select: { order: true, name: true } } } });
  const keepOpen = opps.find((o) => o.customerId === keepId);
  const dropOpen = opps.filter((o) => o.customerId === dropId);
  const pool = keepOpen && dropOpen.length ? [keepOpen, ...dropOpen] : [];
  const survivor = pool.length ? [...pool].sort((a, b) => b.stage.order - a.stage.order || a.createdAt.getTime() - b.createdAt.getTime())[0] : null;
  const folded = survivor ? pool.filter((o) => o.id !== survivor.id) : [];

  await audit(userId, "customer", keep.id, "merge", {
    kept: { id: keep.id, displayName: keep.displayName, phone: keep.phone, email: keep.email },
    merged: { ...drop, has: dropSide.has },
    foldedDeals: folded.map((o) => ({ id: o.id, stage: o.stage.name, into: survivor!.id, createdAt: o.createdAt, ownerId: o.ownerId, setterId: o.setterId })),
  });

  await db.$transaction(async (tx) => {
    // 1. Fold duplicate open deals into the survivor deal.
    for (const o of folded) {
      const s = survivor!;
      const w = { opportunityId: o.id }, to = { opportunityId: s.id };
      await tx.activity.updateMany({ where: w, data: to });
      await tx.appointment.updateMany({ where: w, data: to });
      await tx.noSaleReport.updateMany({ where: w, data: to });
      await tx.quote.updateMany({ where: w, data: to });
      await tx.contract.updateMany({ where: w, data: to });
      await tx.callRecording.updateMany({ where: w, data: to });
      await tx.financingLoan.updateMany({ where: w, data: to });
      await tx.siteDrawing.updateMany({ where: w, data: to });
      const fill: Prisma.OpportunityUncheckedUpdateInput = {};
      for (const f of ["ownerId", "setterId", "leadSourceId", "campaign", "eventId", "eventWorkerId", "eventWorker2Id", "propertyId", "nextActionAt", "nextActionNote",
        "qualTimeline", "qualBudget", "qualDecisionMakers", "qualHomeowner", "qualFinancing"] as const)
        if (blank(s[f]) && !blank(o[f])) (fill as Record<string, unknown>)[f] = o[f];
      if (!s.qualProjects.length && o.qualProjects.length) fill.qualProjects = o.qualProjects;
      if (o.firstContactAt && (!s.firstContactAt || o.firstContactAt < s.firstContactAt)) fill.firstContactAt = o.firstContactAt;
      if (n(o.value) > n(s.value)) fill.value = o.value;
      // The board's "3d ago" is how long the person has been waiting: keep the earlier arrival.
      if (o.createdAt < s.createdAt) fill.createdAt = o.createdAt;
      const uniq: Prisma.OpportunityUncheckedUpdateInput = {};
      if (!s.arcsiteProjectId && o.arcsiteProjectId) uniq.arcsiteProjectId = o.arcsiteProjectId;
      if (!s.jobberRequestId && o.jobberRequestId) uniq.jobberRequestId = o.jobberRequestId;
      await tx.opportunity.delete({ where: { id: o.id } });
      await tx.opportunity.update({ where: { id: s.id }, data: { ...fill, ...uniq, customerId: keepId } });
      Object.assign(s, fill, uniq);
    }

    // 2. Everything on the merged customer moves to the kept one.
    const w = { customerId: dropId }, to = { customerId: keepId };
    // Same street on both: keep one address and point its deals, quotes, jobs and drawings at it.
    const [keepProps, dropProps] = await Promise.all([keepId, dropId].map((id) => tx.property.findMany({ where: { customerId: id } })));
    const street = (p: { street1: string | null }) => (p.street1 ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const p of dropProps) {
      const twin = !p.jobberId && street(p) ? keepProps.find((k) => street(k) === street(p)) : null;
      if (!twin) continue;
      const pw = { propertyId: p.id }, pt = { propertyId: twin.id };
      await tx.opportunity.updateMany({ where: pw, data: pt });
      await tx.quote.updateMany({ where: pw, data: pt });
      await tx.job.updateMany({ where: pw, data: pt });
      await tx.siteDrawing.updateMany({ where: pw, data: pt });
      await tx.property.delete({ where: { id: p.id } });
    }
    await tx.property.updateMany({ where: w, data: to });
    await tx.opportunity.updateMany({ where: w, data: to });
    await tx.activity.updateMany({ where: w, data: to });
    await tx.appointment.updateMany({ where: w, data: to });
    await tx.quote.updateMany({ where: w, data: to });
    await tx.job.updateMany({ where: w, data: to });
    await tx.invoice.updateMany({ where: w, data: to });
    await tx.contract.updateMany({ where: w, data: to });
    await tx.changeOrder.updateMany({ where: w, data: to });
    await tx.task.updateMany({ where: w, data: to });
    await tx.callRecording.updateMany({ where: w, data: to });
    await tx.financingLoan.updateMany({ where: w, data: to });
    await tx.jobPhoto.updateMany({ where: w, data: to });
    await tx.serviceCall.updateMany({ where: w, data: to });
    await tx.textMedia.updateMany({ where: w, data: to });
    await tx.textMessage.updateMany({ where: w, data: to });
    await tx.customerMessage.updateMany({ where: w, data: to });
    await tx.reviewRequest.updateMany({ where: w, data: to });
    await tx.jobberFile.updateMany({ where: w, data: to });
    await tx.review.updateMany({ where: w, data: to });
    await tx.pergolaInstall.updateMany({ where: w, data: to });
    await tx.siteDrawing.updateMany({ where: w, data: to });
    await tx.pergolaDraft.updateMany({ where: w, data: to });
    await tx.savedCard.updateMany({ where: w, data: to });
    await tx.cardDecline.updateMany({ where: w, data: to });
    // One photo share link per customer: the kept one's stays.
    if (await tx.photoShare.count({ where: to })) await tx.photoShare.deleteMany({ where: w });
    else await tx.photoShare.updateMany({ where: w, data: to });
    await tx.customer.updateMany({ where: { referredById: dropId, id: { not: keepId } }, data: { referredById: keepId } });
    await tx.customer.updateMany({ where: { mergedIntoId: dropId }, data: { mergedIntoId: keepId } });
    if (keep.referredById === dropId) data.referredById = null;

    // 3. The merged record stays, archived, pointing at the kept one.
    await tx.customer.update({ where: { id: dropId }, data: { ...clearIds, mergedIntoId: keepId, archived: true, referredById: null } });
    await tx.customer.update({ where: { id: keepId }, data: { ...data, ...moveIds } });
    await tx.activity.create({ data: { type: "customer_merged", customerId: keepId, userId, opportunityId: survivor?.id ?? null,
      body: `${user?.name ?? "Someone"} merged duplicate ${drop.displayName}${[drop.phone, drop.email].filter(Boolean).length ? ` (${[drop.phone, drop.email].filter(Boolean).join(", ")})` : ""} into this customer${dropSide.has.length ? `: ${dropSide.has.join(", ")} moved over` : ""}.${folded.length ? " Their two lead deals are now one." : ""}` } });
  }, { timeout: 60_000, maxWait: 10_000 });

  return { keptName: keep.displayName, mergedName: drop.displayName };
}

/** Customers to pick from on the merge screen's search (name, phone or email). */
export async function searchMergeCandidates(q: string, excludeId: string) {
  const term = q.trim();
  if (term.length < 2) return [];
  const d = term.replace(/\D/g, "");
  return db.customer.findMany({
    where: { id: { not: excludeId }, mergedIntoId: null, isTest: false,
      OR: [{ displayName: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } },
        ...(d.length >= 4 ? [{ phone: { contains: d } }, { phone2: { contains: d } }] : [])] },
    orderBy: { updatedAt: "desc" }, take: 15,
    select: { id: true, displayName: true, phone: true, email: true, billingCity: true, archived: true, createdAt: true } });
}
