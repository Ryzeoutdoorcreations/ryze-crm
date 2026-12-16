import "server-only";
/**
 * Onyx follow-up texts (David 2026-12-11): for leads in Follow up and deals in Follow-Up / Rehash (or anyone the rep wants to
 * check in with), Onyx writes a short, personal text from what RyzeOS already knows: the rep's notes, the qualifying answers,
 * the no-sale check-in (objection, price quoted), the quote and the last texts. It only drafts: the text lands in the reply box
 * of the conversation, the rep reads it, edits it if they want and taps Send themselves (texting stays on GoHighLevel).
 * Uses Claude Haiku (fast, a fraction of a cent each), the AI on/off switch and monthly budget (Settings > AI assistant),
 * and records the cost in AiUsage like the rest of Onyx.
 */
import { db } from "../db";
import { can, type PermissionMap } from "../permissions";
import { OBJECTIONS, LIKELIHOOD, qualifyingLine, type Objection } from "../qualify";
import { client, guard, record, textOf } from "../academy-roleplay";
import { QUICK_MODEL } from "./assistant";

export const DRAFT_STYLES = {
  friendly: "Friendly check-in",
  short: "Shorter",
  objection: "Answer the objection",
  value: "Give them a reason",
  last: "Last try",
} as const;
export type DraftStyle = keyof typeof DRAFT_STYLES;
export const isDraftStyle = (v: unknown): v is DraftStyle => typeof v === "string" && v in DRAFT_STYLES;

const STYLE_RULE: Record<DraftStyle, string> = {
  friendly: "A warm, personal check-in that mentions one specific thing about their project and ends with an easy question.",
  short: "Very short: one or two sentences, under 160 characters, casual, ends with a simple yes/no question.",
  objection: "Gently address the main objection or hesitation on record (price, timing, spouse, other quotes, financing, HOA) with one helpful point, then an easy question. If none is on record, ask what's holding them back.",
  value: "Give them one real reason to pick it back up (a design idea for their yard, financing options, getting on the schedule before the busy season, a quick revisit to adjust the design) without inventing discounts or deadlines. End with an easy question.",
  last: "A polite last check-in: say you don't want to bug them and ask if they'd like you to keep their project open or close it out for now. No guilt, no pressure.",
};

const AZ = "America/Phoenix";
const day = (d: Date) => d.toLocaleDateString("en-US", { timeZone: AZ, month: "short", day: "numeric", year: "numeric" });
const ago = (d: Date) => { const n = Math.floor((Date.now() - d.getTime()) / 86_400_000); return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`; };
const money = (v: unknown) => `$${Number(v).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
const clip = (s: string | null | undefined, n = 280) => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

type Who = { user: { id: string; name: string }; perms: PermissionMap };

/** Everything Onyx gets to read about the customer, as plain lines. The caller has already checked this person may see them. */
export async function followUpContext(customerId: string, who: Who) {
  const c = await db.customer.findUnique({ where: { id: customerId }, select: { displayName: true, firstName: true, billingCity: true, notes: true, textOptOut: true,
    opportunities: { orderBy: { updatedAt: "desc" }, take: 1, select: { id: true, title: true, lostReason: true, nextActionNote: true, createdAt: true,
      qualTimeline: true, qualBudget: true, qualDecisionMakers: true, qualProjects: true, qualHomeowner: true, qualFinancing: true,
      stage: { select: { name: true, key: true } }, leadSource: { select: { name: true } }, owner: { select: { name: true } } } },
    appointments: { where: { type: "sales" }, orderBy: { startAt: "desc" }, take: 1, select: { startAt: true, status: true, assignedTo: { select: { name: true } },
      noSale: { select: { outcome: true, objection: true, objectionNote: true, decisionMakers: true, priceQuoted: true, likelihood: true, followUpAt: true } } } },
    quotes: { where: { status: { notIn: ["archived"] } }, orderBy: { updatedAt: "desc" }, take: 1, select: { title: true, status: true, total: true, sentAt: true, viewedAt: true,
      options: { orderBy: [{ selected: "desc" }, { order: "asc" }], take: 1, select: { name: true, lineItems: { where: { isOptional: false }, take: 10, select: { name: true } } } } } },
    activities: { where: { type: { in: ["note", "call", "contact_attempt", "follow_up", "no_sale", "text", "email", "stage_change", "appointment"] } }, orderBy: { occurredAt: "desc" }, take: 12,
      select: { type: true, body: true, occurredAt: true, user: { select: { name: true } } } },
    texts: { orderBy: { sentAt: "desc" }, take: 8, select: { direction: true, body: true, sentAt: true } } } });
  if (!c) throw new Error("Customer not found.");
  const o = c.opportunities[0], a = c.appointments[0], q = c.quotes[0];
  const prices = can(who.perms, "quotes") || can(who.perms, "financials");
  const lines: string[] = [
    `Customer: ${c.displayName}${c.firstName ? ` (first name ${c.firstName})` : ""}${c.billingCity ? `, ${c.billingCity} AZ` : ""}`,
  ];
  if (o) {
    lines.push(`Deal: ${o.title} · stage ${o.stage.name}${o.leadSource ? ` · lead from ${o.leadSource.name}` : ""} · came in ${day(o.createdAt)}${o.owner ? ` · rep ${o.owner.name}` : ""}`);
    const qual = qualifyingLine(o);
    if (qual) lines.push(`Qualifying answers: ${qual}`);
    if (o.nextActionNote) lines.push(`Next step noted: ${clip(o.nextActionNote)}`);
    if (o.lostReason) lines.push(`Lost reason noted: ${clip(o.lostReason)}`);
  }
  if (a) {
    lines.push(`Last design appointment: ${day(a.startAt)} (${ago(a.startAt)}), ${a.status}${a.assignedTo ? ` with ${a.assignedTo.name}` : ""}`);
    const n = a.noSale;
    if (n?.outcome === "no_sale") lines.push(`Rep's no-sale check-in: objection "${n.objection === "other" ? clip(n.objectionNote) : OBJECTIONS[n.objection as Objection] ?? n.objection}"`
      + `${n.objection !== "other" && n.objectionNote ? ` (${clip(n.objectionNote)})` : ""}`
      + `${n.decisionMakers == null ? "" : n.decisionMakers ? "; both decision makers were there" : "; not both decision makers were there"}`
      + `${n.priceQuoted && prices ? `; quoted ${money(n.priceQuoted)}` : ""}${n.likelihood ? `; rep thinks ${LIKELIHOOD[n.likelihood as keyof typeof LIKELIHOOD]?.toLowerCase()}` : ""}`);
  }
  if (q) {
    const items = q.options[0]?.lineItems.map((l) => l.name).filter((x) => !/operations|logistics|permit|disposal|haul/i.test(x)) ?? [];
    lines.push(`Latest quote: ${q.title ?? "Quote"} (${q.status}${q.sentAt ? `, sent ${day(q.sentAt)}` : ""}${q.viewedAt ? `, they opened it ${ago(q.viewedAt)}` : ""})${prices ? ` · ${money(q.total)}` : ""}${items.length ? ` · includes ${[...new Set(items)].slice(0, 8).join(", ")}` : ""}`);
  }
  if (c.notes) lines.push(`Customer notes: ${clip(c.notes, 400)}`);
  if (c.activities.length) {
    lines.push("Recent activity (newest first):");
    for (const x of c.activities) if (x.body) lines.push(`- ${day(x.occurredAt)} ${x.type}${x.user ? ` by ${x.user.name}` : ""}: ${clip(x.body, 220)}`);
  }
  if (c.texts.length) {
    lines.push("Last texts (oldest first):");
    for (const t of [...c.texts].reverse()) if (t.body) lines.push(`- ${day(t.sentAt)} ${t.direction === "in" ? "CUSTOMER" : "RYZE"}: ${clip(t.body, 240)}`);
  }
  return { lines, optOut: c.textOptOut, name: c.firstName || c.displayName.split(/\s+/)[0], lastIn: c.texts[0]?.direction === "in" };
}

const SYSTEM = `You write one text message (SMS) that a sales rep at Ryze Outdoor Creations will send to a homeowner. Ryze designs and installs artificial turf, pavers, block walls, aluminum pergolas, BBQ islands and fire pits in Arizona. The homeowner met with Ryze or asked about a project but hasn't signed yet. The rep reads your draft and taps Send.

Rules:
- Write ONLY the text message itself. No quotes around it, no "Here's a draft", no options, no notes to the rep.
- Sound like a real person texting from their phone: casual, warm, plain words, contractions. Use their first name once.
- Mention one specific detail from the notes (their project, what they wanted, what they said) so it's clearly personal. Never sound like a mass text.
- One clear, easy next step, usually a question they can answer in a word ("Want me to send over a couple of options?", "Would Saturday morning work to swing by?").
- Under 300 characters unless told shorter. At most one emoji, and only if it fits.
- If the customer's last text hasn't been answered, reply to it first.
- Never invent prices, discounts, promotions, deadlines, warranties, install dates or facts that aren't in the notes. Don't mention the dollar amount of the quote unless asked to. No fake urgency, no guilt, no pressure.
- Never mention notes, check-ins, stages, the CRM, AI or that this was drafted.
- End with "- {rep}" on the same line or a new line.`;

/** Drafts the text. Returns the text, or an error to show the person. */
export async function draftFollowUpText(customerId: string, who: Who, style: DraftStyle = "friendly", previous?: string | null): Promise<{ text?: string; error?: string }> {
  const blocked = await guard();
  if (blocked) return { error: blocked };
  const ctx = await followUpContext(customerId, who);
  if (ctx.optOut) return { error: "They texted STOP, so texts to them are blocked." };
  const rep = who.user.name.split(/\s+/)[0];
  const ask = [
    `What RyzeOS knows (today is ${day(new Date())}):`, ...ctx.lines, "",
    `Style: ${STYLE_RULE[style]}`,
    previous ? `Write a different version from this earlier draft: "${clip(previous, 400)}"` : "",
    ctx.lastIn ? "Their last text to Ryze is the newest message above: answer it." : "",
    `The rep sending it is ${rep}.`,
  ].filter(Boolean).join("\n");
  try {
    const msg = await client().messages.create({ model: QUICK_MODEL, max_tokens: 1000, thinking: { type: "disabled" }, system: SYSTEM.replace("{rep}", rep), messages: [{ role: "user", content: ask }] });
    await record(who.user.id, msg);
    const text = textOf(msg).replace(/^["“]|["”]$/g, "").trim();
    if (!text) return { error: "Onyx couldn't write one this time. Try again." };
    return { text: text.slice(0, 1000) };
  } catch (e) {
    console.error("follow-up draft failed", e);
    return { error: "Onyx couldn't write a draft right now. Try again in a minute." };
  }
}
