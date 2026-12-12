/**
 * Ryze Academy sales practice (David 2026-12-05): a rep runs an appointment with an AI homeowner (Haiku plays the
 * customer, fast and cheap), then Sonnet coaches them with a scorecard. Uses the AI assistant's monthly budget and
 * on/off switch (Settings > AI assistant) and records cost in AiUsage.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { costMicros, DEEP_MODEL, monthSpend, QUICK_MODEL } from "@/lib/ai/assistant";
import { CONFIRM, SKILLS, type Skill } from "@/lib/academy";
import { asSteps, type Session } from "@/lib/academy-server";

export type Turn = { role: "rep" | "customer"; text: string };
export type Feedback = { summary: string; strengths: string[]; improve: string[]; skills: Partial<Record<Exclude<Skill, "full">, number>>; tryInstead: { you: string; try: string }[] };

export const client = () => new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 22_000 });
const MAX_TURNS = 60;

export async function guard(): Promise<string | null> {
  if (!process.env.ANTHROPIC_API_KEY) return "AI isn't set up yet (the Anthropic API key is missing).";
  if (!(await getSetting("ai.enabled"))) return "AI is turned off right now. An owner can turn it on in Settings > AI assistant.";
  if ((await monthSpend()) >= (Number(await getSetting("ai.monthlyBudget")) || 0)) return "AI has reached this month's spending limit. An owner can raise it in Settings > AI assistant.";
  return null;
}

export async function record(userId: string | null, msg: Anthropic.Message) {
  await db.aiUsage.create({ data: { userId, model: msg.model, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens,
    cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0, cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0, toolCalls: 0,
    costMicros: costMicros(msg.model, msg.usage as unknown as Anthropic.Beta.BetaUsage) } }).catch((e) => console.error("roleplay usage", e));
}

export const textOf = (m: Anthropic.Message) => m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();

function customerSystem(persona: string, difficulty: number) {
  return `You are role-playing a homeowner in Arizona during an in-home sales appointment with a sales rep from Ryze Outdoor Creations (artificial turf, pavers, walls, aluminum pergolas, BBQ islands and fire pits). This is practice for the rep.

Your character:
${persona}

Rules:
- Stay in character as the homeowner the whole time. Never say you are an AI, never coach the rep, never break character, even if asked.
- Talk like a real person: 1 to 3 short sentences, casual. No lists, no markdown, no stage directions.
- Only share details when the rep asks good questions. Don't volunteer your budget, timeline or worries all at once.
- Difficulty ${difficulty} of 3: ${difficulty === 1 ? "friendly and easy to talk to, a few mild concerns" : difficulty === 2 ? "realistic: real concerns and at least one objection you need answered before moving forward" : "tough: skeptical, pushes back hard on price and pressure, needs strong answers before committing"}.
- Don't make up Ryze's prices, warranties or policies. React to what the rep tells you; ask about them if you care.
- If the rep asks for the sale and has truly earned it (built trust, understood your needs, answered your concerns), you can agree. If not, stall or object realistically.
- If the rep is rude or pushy, get colder.`;
}

type Sc = { courseId: string | null };
/** Where the practice starts: at the front door, or (10-step sales process scenarios) at that step of the appointment. */
async function stage(sc: Sc) {
  const c = sc.courseId ? await db.academyCourse.findUnique({ where: { id: sc.courseId }, select: { title: true } }) : null;
  const step = c?.title.replace(/^\d+\.\s*/, "");
  return step && !/^arrival/i.test(step)
    ? `(Practice starts at the "${step}" step of the appointment; the earlier steps already happened. Say your first line to the rep, in character, in one or two sentences.)`
    : "(The rep has just arrived and knocked on your front door. Open the door and greet them in one or two sentences, in character.)";
}

/** Start a practice appointment: the customer opens the door. */
export async function startRoleplay(s: Session, scenarioId: string) {
  const err = await guard();
  if (err) return { error: err };
  const sc = await db.academyScenario.findFirst({ where: { id: scenarioId, active: true, kind: "roleplay" } });
  if (!sc) return { error: "That practice customer isn't available." };
  const msg = await client().messages.create({ model: QUICK_MODEL, max_tokens: 200, system: customerSystem(sc.persona, sc.difficulty),
    messages: [{ role: "user", content: await stage(sc) }] });
  await record(s.user.id, msg);
  const r = await db.academyRoleplay.create({ data: { userId: s.user.id, scenarioId: sc.id, focus: sc.focus, messages: [{ role: "customer", text: textOf(msg) || "Hi! Come on in." }] } });
  return { id: r.id };
}

/** The rep said something; the customer answers. */
export async function repSays(s: Session, id: string, text: string) {
  const r = await db.academyRoleplay.findFirst({ where: { id, userId: s.user.id, endedAt: null } });
  if (!r) return { error: "This practice session has ended." };
  const sc = r.scenarioId ? await db.academyScenario.findUnique({ where: { id: r.scenarioId } }) : null;
  if (!sc) return { error: "This practice customer was removed." };
  const turns = [...(r.messages as Turn[]), { role: "rep" as const, text: text.slice(0, 2000) }];
  if (turns.length > MAX_TURNS) return { error: "That's a long appointment! Tap End & get coached to see your scorecard." };
  const err = await guard();
  if (err) return { error: err };
  // The customer is the assistant; the rep is the user. Opening line sits after a stage-direction user turn.
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: await stage(sc) }];
  for (const t of turns) messages.push({ role: t.role === "customer" ? "assistant" : "user", content: t.text });
  try {
    const msg = await client().messages.create({ model: QUICK_MODEL, max_tokens: 300, system: customerSystem(sc.persona, sc.difficulty), messages });
    await record(s.user.id, msg);
    const reply = textOf(msg) || "Hmm.";
    await db.academyRoleplay.update({ where: { id }, data: { messages: [...turns, { role: "customer", text: reply }] } });
    return { reply };
  } catch (e) {
    console.error("roleplay reply", e);
    return { error: "The customer didn't answer (AI error). Try again." };
  }
}

/**
 * Approved Ryze sales knowledge, so the coach judges against what Ryze actually teaches. For a 10-step sales process
 * scenario, that step's own lessons come first.
 */
async function salesKnowledge(courseId?: string | null) {
  const where = { approval: "approved", module: { course: { status: "published", category: { slug: { in: ["sales", "advanced-sales"] } } } } };
  const own = courseId ? await db.academyLesson.findMany({ where: { approval: "approved", module: { courseId } }, orderBy: [{ module: { order: "asc" } }, { order: "asc" }], select: { id: true, title: true, steps: true } }) : [];
  const rest = await db.academyLesson.findMany({ where: { ...where, id: { notIn: own.map((l) => l.id) } }, orderBy: [{ module: { course: { order: "asc" } } }, { order: "asc" }], select: { id: true, title: true, steps: true }, take: 40 });
  const lessons = [...own, ...rest];
  return lessons.map((l) => `## ${l.title}\n${asSteps(l.steps).map((x) => `${x.title}: ${x.body.split(/\n\s*\n/).filter((p) => !p.trim().startsWith(CONFIRM)).join(" ")}`).join("\n")}`).join("\n\n").replace(/\*\*/g, "").slice(0, 14_000);
}

/** End the appointment and coach the rep. */
export async function endRoleplay(s: Session, id: string) {
  const r = await db.academyRoleplay.findFirst({ where: { id, userId: s.user.id } });
  if (!r) return { error: "Practice session not found." };
  if (r.endedAt) return { ok: true };
  const turns = r.messages as Turn[];
  if (turns.filter((t) => t.role === "rep").length < 2) {
    await db.academyRoleplay.update({ where: { id }, data: { endedAt: new Date() } });
    return { ok: true };
  }
  const err = await guard();
  if (err) return { error: err };
  const sc = r.scenarioId ? await db.academyScenario.findUnique({ where: { id: r.scenarioId } }) : null;
  const focus = SKILLS[r.focus as Skill] ?? "Full appointment";
  const system = `You are a sales coach at Ryze Outdoor Creations reviewing a practice appointment between a rep and an AI homeowner. Be specific, encouraging and direct. Judge against how Ryze sells (below) and general best practice for in-home sales. Never invent Ryze facts; if the rep stated a Ryze price, warranty or policy that contradicts the material below, point it out.

${sc?.expected ? `This scenario's training card (approved):
Objective: ${sc.objective}
Expected behavior: ${sc.expected}${sc.wordTrack ? `\nRecommended response: ${sc.wordTrack}` : ""}
Evaluation criteria:
${sc.criteria}
Common mistakes:
${sc.mistakes}

` : ""}Ryze sales material (approved):
${await salesKnowledge(sc?.courseId)}

Reply with ONLY a JSON object, no other text:
{"score": 0-100, "summary": "2-3 sentences", "strengths": ["..."], "improve": ["..."], "skills": {"discovery": 1-5, "presentation": 1-5, "objections": 1-5, "negotiation": 1-5, "closing": 1-5}, "tryInstead": [{"you": "what the rep said", "try": "a better way to say it"}]}
Give 2-4 strengths, 2-4 things to improve, and up to 3 tryInstead lines. Score skills that never came up as 0.`;
  const transcript = turns.map((t) => `${t.role === "rep" ? "REP" : "HOMEOWNER"}: ${t.text}`).join("\n");
  try {
    const msg = await client().messages.create({ model: DEEP_MODEL, max_tokens: 1500, system,
      messages: [{ role: "user", content: `Practice focus: ${focus}.\nThe homeowner: ${sc?.title ?? "custom"}. ${sc?.persona ?? ""}\n\nTranscript:\n${transcript}` }] });
    await record(s.user.id, msg);
    const raw = textOf(msg);
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Feedback & { score: number };
    const fb: Feedback = { summary: String(j.summary ?? ""), strengths: (j.strengths ?? []).map(String).slice(0, 5), improve: (j.improve ?? []).map(String).slice(0, 5),
      skills: Object.fromEntries(Object.entries(j.skills ?? {}).map(([k, v]) => [k, Math.max(0, Math.min(5, Number(v) || 0))])), tryInstead: (j.tryInstead ?? []).slice(0, 4).map((x) => ({ you: String(x.you ?? ""), try: String(x.try ?? "") })) };
    await db.academyRoleplay.update({ where: { id }, data: { endedAt: new Date(), score: Math.max(0, Math.min(100, Math.round(Number(j.score) || 0))), feedback: fb as object } });
    // A coached AI run counts as practicing the scenario (Roleplay Center).
    if (r.scenarioId) await db.academyPractice.create({ data: { userId: s.user.id, scenarioId: r.scenarioId, roleplayId: id } });
    return { ok: true };
  } catch (e) {
    console.error("roleplay coach", e);
    return { error: "The coach couldn't score this one (AI error). Try End again." };
  }
}
