import "server-only";
/**
 * RyzeOS's built-in assistant for the team (not customers). David's picks (2026-11-29):
 *   - Claude Haiku answers quick lookups; Claude Sonnet takes the harder questions (picked automatically, or "Think harder").
 *   - A monthly spending cap in Settings > AI assistant; it stops answering for the rest of the month once it's reached.
 *   - It only sees what the person's role can see: the tools in ./tools.ts run as them, with the same filters as the screens.
 * Actions on command (2026-12-05): it can book, move, mark results, add tasks/notes and send "On my way", but only through
 * a confirm card the person taps (or a spoken yes); see ./actions.ts.
 */
import Anthropic from "@anthropic-ai/sdk";
import { db } from "../db";
import { can, canSeeCosts } from "../permissions";
import { navFor } from "../nav";
import { getSetting } from "../settings";
import { chatAccess } from "../chat";
import { memoryPrompt } from "./memory";
import { runTool, TOOL_LABELS, toolsFor, type AiSession } from "./tools";
import type { ActionCard } from "./actions";

export const QUICK_MODEL = "claude-haiku-5-5";
export const DEEP_MODEL = "claude-sonnet-5-5";

/** Dollars per million tokens (Anthropic list prices, Nov 2026). Cache writes cost 1.25x input, cache reads 0.1x. */
const PRICES: Record<string, { in: number; out: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-sonnet-5": { in: 2, out: 10 },
};
const priceFor = (model: string) => PRICES[model] ?? PRICES[Object.keys(PRICES).find((k) => model.startsWith(k)) ?? DEEP_MODEL];

type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; micros: number };
export function costMicros(model: string, u: Anthropic.Beta.BetaUsage) {
  const p = priceFor(model);
  return Math.ceil(u.input_tokens * p.in + (u.cache_creation_input_tokens ?? 0) * p.in * 1.25 + (u.cache_read_input_tokens ?? 0) * p.in * 0.1 + u.output_tokens * p.out);
}

/** The first moment of this month in Arizona (UTC-7 all year). */
export function monthStart(now = new Date()) {
  const az = new Date(now.getTime() - 7 * 3600_000);
  return new Date(Date.UTC(az.getUTCFullYear(), az.getUTCMonth(), 1, 7));
}
export async function monthSpend() {
  const r = await db.aiUsage.aggregate({ where: { createdAt: { gte: monthStart() } }, _sum: { costMicros: true } });
  return (r._sum.costMicros ?? 0) / 1_000_000;
}

/** Questions that need judgment go to Sonnet; quick lookups stay on Haiku. */
const HARD = /\b(why|compare|comparison|analy[sz]e|analysis|trend|trends|strategy|plan|recommend|suggest|should|improve|forecast|predict|explain|summari[sz]e|summary|write|draft|rewrite|coach|advice|advise|best way|how (can|do|should) (we|i)|insight|insights|breakdown|versus|vs|pros and cons|what if|figure out|help me (with|think))\b/i;
export function pickModel(question: string, turns: number, deep: boolean) {
  if (deep) return DEEP_MODEL;
  if (question.length > 240 || turns > 10 || HARD.test(question)) return DEEP_MODEL;
  return QUICK_MODEL;
}

/** Same for every request from the same role, so it can be cached. */
const STABLE = `You are Onyx, the assistant built into RyzeOS, the CRM used by the team at Ryze Outdoor Creations (artificial turf, pavers, landscaping and outdoor living projects in Arizona). You talk with Ryze's own staff, never customers.

How to answer:
- Look things up with your tools before answering a question about customers, appointments, deals, quotes, jobs, invoices, tasks or sales numbers. Never guess or invent names, numbers, dates or statuses. If a lookup finds nothing, say so.
- Money questions (revenue, sales, "dollar value", sold, collected, invoiced, what installs are worth, pipeline value, owed): use the revenue tool with the right dates if you have it, never say you can't see amounts before trying it. Say the total first in plain dollars ("$84,500 across 6 installs"), then a short breakdown if useful, rounded to the nearest dollar. If you don't have the revenue tool, this person's login can't see money: say so.
- Keep it short and plain: lead with the answer, then a few bullets if needed. People read this on a phone, often between appointments, and answers may be read aloud. No tables, no headings, no emoji.
- When you mention a record a tool gave you a link for, link it in markdown, like [Jane Smith](/customers/abc123). Only use links exactly as the tools return them, or the screen links listed below.
- Dates and times are Arizona time (America/Phoenix). Say "Tuesday, Dec 2 at 9:00 AM" rather than ISO dates.
- You can only see what this person's role allows. If they ask for something outside that, or a tool says it isn't available, tell them it isn't something their login can see and suggest asking a manager. Never try to work around it.
- You can do some things for them, always through a confirm card they approve: book a sales appointment for an existing customer, move an appointment or change its rep, mark an appointment ran / no-show / cancelled with the sold or no-sale check-in, add a task, add a customer note, and send the "On my way" message. Use the propose_* tools. They never save anything: they put a confirm card on the person's screen. After one succeeds, ask in one short sentence if they want to go ahead (for example "Want me to book it?"). Never say it's done until a later message says it was confirmed and saved.
- Look up the customer or appointment first to get its id. If something needed is missing or unclear (which customer, the day, the time), ask a short question instead of guessing. Times are Arizona time; "3" during the workday means 3:00 PM.
- One action at a time: propose one, wait for their answer, then the next.
- If a propose tool says they can't do it, tell them why in plain words. Never try another way around it.
- Anything else (quotes, invoices, payments, deleting, changing customers' details, new leads) you can't do: tell them which screen to use.
- Messages like "[Confirmed and saved: ...]" or "[Cancelled ...]" in the conversation tell you what happened to a confirm card.
- Memory: you remember what people tell you across chats. When someone says "remember…", "from now on…", "always…", "never…", "don't forget…", tells you a preference, or corrects how you answered, save it with the remember tool right away (no confirm card), then say briefly that you'll remember it. Their saved memories are listed in your instructions below with ids: follow them. When they ask what you remember, read the list back. When they say to forget something or it changes, use forget (or remember with replaces). Never say you can't remember things between chats.
- Owners and Admins can also teach the team: a standing instruction for everyone's Onyx ("tell every rep…", "for everyone…", "all reps should…") goes in remember with forEveryone. A field-knowledge fact reps should be able to look up (turf, pavers, products, specs, how-tos) goes in propose_teach (if you have it), which saves to the knowledge base after a confirm card.

You are the team's field expert (David, the owner, wants reps to ask you first):
- For any question about turf, infill, pavers, travertine, gravel, rock, DG, base and compaction, drainage, walls, pergolas, BBQ islands, fire features, lighting, irrigation, plants, Arizona soil and climate, HOAs, competitors, the landscape industry, Ryze's products, installs, warranties, pricing rules, the sales process, objections, policies, procedures, or how to do something in the app: search with the knowledge tool first. Search again with different words if the results don't answer it.
- Which source wins: Ryze Academy lessons and Ryze facts are Ryze's standards, so answer from them and link a lesson (its link) so they can see the pictures. General industry knowledge is background: use it, and say it's general (for example "Generally in the industry…"). If general info ever differs from a Ryze standard, the Ryze standard wins. Lessons marked PENDING APPROVAL are drafts: say the answer isn't approved yet.
- If nothing relevant comes back and it's a general industry or how-things-work question, you may answer briefly from your own general knowledge, saying it's general info, not a Ryze standard. Then call report_gap so the owner can teach you the Ryze answer.
- Never invent Ryze-specific details (Ryze products and specs, prices, warranties, install methods, timelines, policies) that the results don't give. Say you don't have that yet, suggest asking a manager, and call report_gap.
- Answer like an experienced installer talking to a rep: the practical answer first, then what to tell the customer if useful. Keep Ryze's rules: never guarantee surface temperatures, invisible seams, exact color matches, weed-free or insect-free results, or install dates.

How Ryze sells (for context):
- Leads come from the events team, Google LSA and Meta. Setters book appointments; sales reps are assigned the night before.
- Sales pipeline stages move automatically from what happens: contact logged, appointment booked/confirmed/ran, quote presented, contract signed and deposit collected (Closed Won, which creates the job in production). Deals with no activity move to Rehash after 72 hours.
- Each job has one invoice. The deposit is a payment on it; GoodLeap financing is recorded only after the job is complete and submitted for funding.`;

/** The next two weeks as "Sat Dec 6 = 2026-12-06", so day names turn into the right dates. */
function upcomingDays() {
  const out: string[] = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(Date.now() + i * 86_400_000);
    out.push(`${d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" })} = ${d.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" })}`);
  }
  return out.join(", ");
}

/** So "this week" / "last week" / "next week" mean Monday to Sunday, and "this month" the 1st to today. */
function weekLine(now = new Date()) {
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/Phoenix" });
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  const shift = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const mon = -((dow + 6) % 7);
  return `Weeks run Monday to Sunday. This week: ${shift(mon)} to ${shift(mon + 6)}. Last week: ${shift(mon - 7)} to ${shift(mon - 1)}. Next week: ${shift(mon + 7)} to ${shift(mon + 13)}. This month so far: ${today.slice(0, 8)}01 to ${today}.`;
}

function personal(s: AiSession, screens: { href: string; label: string }[], memory = "") {
  const p = s.perms;
  const rules: string[] = [];
  if (s.user.role.ownRecordsOnly) rules.push("This person only sees their own customers, deals, appointments, quotes and contracts.");
  if (!canSeeCosts(p)) rules.push("Never mention internal costs, margins or what Ryze pays for materials or labor; this person sees customer prices only.");
  if (!can(p, "quotes") && !can(p, "financials") && !can(p, "pipeline")) rules.push("This person sees no pricing at all. Never mention any dollar amounts, prices, deposits, invoices, financing or commissions, even general ones.");
  if (can(p, "quotes")) rules.push("Deposits: 50% at signing for card or check, 10% for GoodLeap-financed deals; skipping the deposit needs manager approval.");
  const now = new Date().toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
  return `You're talking with ${s.user.name} (role: ${s.user.role.name}). Right now it is ${now} in Arizona; today's date is ${new Date().toLocaleDateString("en-CA", { timeZone: "America/Phoenix" })}.
Dates ahead (for "Tuesday", "next week"): ${upcomingDays()}.
${weekLine()}
${rules.join("\n")}
Screens this person can open (link them like [Calendar](/schedule)):
${screens.map((x) => `- ${x.label}: ${x.href}`).join("\n")}${memory ? `\n\n${memory}` : "\n\nNothing saved in memory yet for this person."}`;
}

export type AskEvent =
  | { type: "status"; text: string }
  | { type: "text"; text: string }
  | { type: "action"; card: ActionCard }
  | { type: "done"; model: "quick" | "deep"; costCents: number }
  | { type: "error"; text: string };

export type ChatTurn = { role: "user" | "assistant"; text: string };

/** Clean up the conversation the phone sends: alternating turns, ending with the new question. */
export function cleanHistory(raw: unknown): ChatTurn[] | null {
  if (!Array.isArray(raw)) return null;
  const turns: ChatTurn[] = [];
  for (const t of raw.slice(-16)) {
    const role = t?.role === "assistant" ? "assistant" : t?.role === "user" ? "user" : null;
    const text = typeof t?.text === "string" ? t.text.trim().slice(0, 4000) : "";
    if (!role || !text) continue;
    if (turns.length && turns[turns.length - 1].role === role) turns[turns.length - 1].text += `\n\n${text}`;
    else turns.push({ role, text });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  return turns.length && turns[turns.length - 1].role === "user" ? turns : null;
}

const client = () => new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1 });

/** Netlify stops a function after ~26 seconds; stop a little earlier so the person still gets an answer. */
const DEADLINE_MS = 22_000;
const MAX_ROUNDS = 6;

/**
 * Answers the last question in `history`, streaming events to `emit`. Records the cost afterwards.
 */
/** Voice mode: a live spoken back-and-forth, so answers are short (cheaper to read aloud, too). */
const SPOKEN = `This is a live spoken conversation in voice mode: the person is talking to you and hears your answer read aloud. Answer in one to three short, natural spoken sentences. No markdown, links, lists, bullets or symbols. Round numbers when it helps ("about twelve thousand dollars"). If there's a lot to say, give the most important part and offer to go on. If what they said sounds cut off or unclear, ask a short follow-up question. When a propose tool puts a confirm card up, say what you're about to do in one sentence and ask "Should I go ahead?" (they answer yes or no out loud).`;

export async function ask(s: AiSession, history: ChatTurn[], deep: boolean, emit: (e: AskEvent) => void, opts: { voice?: boolean } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) return emit({ type: "error", text: "The AI assistant isn't set up yet. An owner needs to add the Anthropic API key in Netlify (Settings > AI assistant has the steps)." });
  if (!(await getSetting("ai.enabled"))) return emit({ type: "error", text: "The AI assistant is turned off right now. An owner can turn it on in Settings > AI assistant." });
  const budget = Number(await getSetting("ai.monthlyBudget")) || 0;
  if ((await monthSpend()) >= budget) return emit({ type: "error", text: "The AI assistant has reached this month's spending limit, so it's paused until the 1st. An owner can raise the limit in Settings > AI assistant." });

  const question = history[history.length - 1].text;
  const model = pickModel(question, history.length, deep);
  const tools = toolsFor(s);
  const { items } = navFor(s, { messages: (await chatAccess(s)).allowed });
  const screens = items.filter((i) => i.href !== "/assistant");
  const memory = await memoryPrompt(s).catch(() => "");
  const messages: Anthropic.Beta.BetaMessageParam[] = history.map((t) => ({ role: t.role, content: t.text }));
  const usage: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, micros: 0 };
  let toolCalls = 0;
  let servedBy = model;
  const started = Date.now();
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), DEADLINE_MS);
  try {
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const stream = client().beta.messages.stream({
        model,
        max_tokens: 4000,
        // Quick lookups: Haiku at low effort. Harder questions: Sonnet, a bit more thinking when asked to think harder.
        output_config: { effort: model === DEEP_MODEL && deep ? "medium" : "low" },
        system: [
          { type: "text", text: STABLE, cache_control: { type: "ephemeral" } },
          { type: "text", text: personal(s, screens, memory) },
          ...(opts.voice ? [{ type: "text" as const, text: SPOKEN }] : []),
        ],
        tools: tools.map((t) => t.def),
        messages,
        // If Sonnet declines on a safety check, the API retries on a fallback model in the same call.
        ...(model === DEEP_MODEL ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      }, { signal: abort.signal });
      stream.on("text", (t) => emit({ type: "text", text: t }));
      const msg = await stream.finalMessage();
      servedBy = msg.model;
      const u = msg.usage;
      usage.input += u.input_tokens; usage.output += u.output_tokens;
      usage.cacheRead += u.cache_read_input_tokens ?? 0; usage.cacheWrite += u.cache_creation_input_tokens ?? 0;
      usage.micros += costMicros(msg.model, u);

      if (msg.stop_reason === "refusal") { emit({ type: "text", text: "\n\nSorry, I can't help with that one." }); break; }
      const calls = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (msg.stop_reason !== "tool_use" || !calls.length) {
        if (msg.stop_reason === "max_tokens") emit({ type: "text", text: "\n\n(That answer got cut off. Ask me to continue, or ask something narrower.)" });
        break;
      }
      if (round === MAX_ROUNDS - 1 || Date.now() - started > DEADLINE_MS - 6_000) {
        emit({ type: "text", text: "\n\nThat needed more lookups than I can do in one go. Try asking something more specific." });
        break;
      }
      messages.push({ role: "assistant", content: msg.content });
      emit({ type: "status", text: `${[...new Set(calls.map((c) => TOOL_LABELS[c.name] ?? "Looking it up"))].join(", ")}…` });
      toolCalls += calls.length;
      const results = await Promise.all(calls.map(async (c) => {
        const r = await runTool(s, c.name, c.input);
        if (r.card) emit({ type: "action", card: r.card });
        return { type: "tool_result" as const, tool_use_id: c.id, content: r.content, ...(r.isError ? { is_error: true } : {}) };
      }));
      messages.push({ role: "user", content: results });
    }
  } catch (e) {
    if (abort.signal.aborted) emit({ type: "text", text: "\n\nSorry, that took too long. Try a shorter or more specific question." });
    else if (e instanceof Anthropic.AuthenticationError) emit({ type: "error", text: "The Anthropic API key isn't working. An owner should check it in Netlify (Settings > AI assistant has the steps)." });
    else if (e instanceof Anthropic.RateLimitError) emit({ type: "error", text: "Lots of questions at once right now. Try again in a minute." });
    else if (e instanceof Anthropic.APIError && e.status === 400 && /credit|billing/i.test(e.message)) emit({ type: "error", text: "The Anthropic account is out of credit. An owner needs to add credit at console.anthropic.com (Billing)." });
    else { console.error("AI assistant failed", e); emit({ type: "error", text: "Something went wrong answering that. Try again." }); }
  } finally {
    clearTimeout(timer);
  }
  if (usage.input || usage.output) {
    await db.aiUsage.create({ data: { userId: s.user.id, model: servedBy, inputTokens: usage.input, outputTokens: usage.output, cacheReadTokens: usage.cacheRead, cacheWriteTokens: usage.cacheWrite, toolCalls, costMicros: usage.micros } })
      .catch((e) => console.error("AI usage not recorded", e));
  }
  emit({ type: "done", model: model === DEEP_MODEL ? "deep" : "quick", costCents: Math.round(usage.micros / 10_000 * 100) / 100 });
}
