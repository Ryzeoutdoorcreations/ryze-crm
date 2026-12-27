/**
 * Onyx's knowledge (David 2026-12-06): reps ask Onyx about turf, pavers, gravel and the industry, and it answers from
 * Ryze Academy lessons plus the Onyx knowledge base (short facts David can add, edit, review and switch off in
 * Ryze Academy > Manage > Teach Onyx).
 *
 * Finding the right facts: every lesson and fact is indexed with a small ranking search (BM25) that understands
 * plurals ("pavers" = "paver") and the words reps actually use ("dog pee" finds pet urine, "DG" finds decomposed
 * granite, "hot" finds heat). Ryze's own lessons and facts rank above general industry facts.
 */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { lessonText, type Audience } from "@/lib/academy";
import { asSteps, audiencesForSession, type Session } from "@/lib/academy-server";
import { costMicros, DEEP_MODEL, monthSpend } from "@/lib/ai/assistant";
import { LATER_FACT_KEYS, SEED_FACTS } from "@/lib/onyx-knowledge-seed";

export const TOPICS: { key: string; label: string; emoji: string }[] = [
  { key: "turf", label: "Artificial turf", emoji: "🌱" },
  { key: "pavers", label: "Pavers & hardscapes", emoji: "🧱" },
  { key: "gravel", label: "Gravel, rock & DG", emoji: "🪨" },
  { key: "walls", label: "Walls", emoji: "🧱" },
  { key: "pergolas", label: "Pergolas", emoji: "⛱️" },
  { key: "kitchens", label: "BBQ islands & kitchens", emoji: "🍖" },
  { key: "fire", label: "Fire features", emoji: "🔥" },
  { key: "lighting", label: "Lighting", emoji: "💡" },
  { key: "irrigation", label: "Irrigation", emoji: "💧" },
  { key: "plants", label: "Plants", emoji: "🌵" },
  { key: "arizona", label: "Arizona, soil & site prep", emoji: "☀️" },
  { key: "business", label: "Selling & the business", emoji: "💼" },
  { key: "ryzeos", label: "Using RyzeOS", emoji: "📱" },
];
export const isTopic = (k: string) => TOPICS.some((t) => t.key === k);
export const topicLabel = (k: string) => TOPICS.find((t) => t.key === k)?.label ?? k;

/* ───────── Starting facts ───────── */

const SEED_FLAG = "onyx.knowledge.seeded";
const LATER_FLAG = "onyx.knowledge.added";
let seeded = false;
/** Adds the starting facts once. After that the database is the truth (deleted facts don't come back). */
export async function ensureOnyxKnowledge() {
  if (seeded) return;
  if (!(await db.setting.findUnique({ where: { key: SEED_FLAG } }))) {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('onyx.knowledge.seeded'))`;
      if (await tx.setting.findUnique({ where: { key: SEED_FLAG } })) return;
      await tx.onyxFact.createMany({ skipDuplicates: true, data: SEED_FACTS.map((f) => ({
        key: f.key, topic: f.topic, question: f.question, answer: f.answer, keywords: f.keywords ?? "", source: f.source,
        audience: f.audience ?? "everyone", status: "live", reviewed: f.source === "ryze",
      })) });
      await tx.setting.create({ data: { key: SEED_FLAG, value: { facts: SEED_FACTS.length, at: new Date().toISOString() } } });
    });
    invalidateKnowledge();
  }
  // Facts written after the first load (e.g. how to set open slots further out, 2026-12-11): each one added once.
  const done = (await db.setting.findUnique({ where: { key: LATER_FLAG } }))?.value as { keys?: string[] } | undefined;
  const todo = LATER_FACT_KEYS.filter((k) => !done?.keys?.includes(k));
  if (todo.length) {
    const facts = SEED_FACTS.filter((f) => todo.includes(f.key));
    await db.onyxFact.createMany({ skipDuplicates: true, data: facts.map((f) => ({
      key: f.key, topic: f.topic, question: f.question, answer: f.answer, keywords: f.keywords ?? "", source: f.source,
      audience: f.audience ?? "everyone", status: "live", reviewed: f.source === "ryze",
    })) });
    const value = { keys: [...(done?.keys ?? []), ...todo] };
    await db.setting.upsert({ where: { key: LATER_FLAG }, update: { value }, create: { key: LATER_FLAG, value } });
    invalidateKnowledge();
  }
  seeded = true;
}

/* ───────── Words ───────── */

const STOP = new Set(("a an the and or of to in on at for by with from into about as is are was were be been being do does did can could " +
  "should would will shall may might must it its this that these those there their they them we our us you your i me my he she his her " +
  "what which who whom whose when where why how much many any some all more most very just than then so if not no yes ryze onyx " +
  "tell know need want get got use used using go going also like good best way thing things please question customer customers ask asked").split(" "));

/** Phrases first, so "decomposed granite" and "fire pit" become one word. */
const PHRASES: [RegExp, string][] = [
  [/decomposed granite/g, "dg"], [/crushed granite/g, "base"], [/road base|aggregate base|class (2|ii) base|\babc\b/g, "base"],
  [/quarter minus|1\/4 minus|1\/4" minus/g, "quarterminus"], [/fire ?pits?/g, "firepit"], [/fire ?places?/g, "fireplace"],
  [/putting greens?/g, "puttinggreen"], [/weed (fabric|barrier|cloth)|landscape fabric/g, "weedfabric"], [/pre-?emergent/g, "preemergent"],
  [/polymeric sand|poly sand|polysweep/g, "polysand"], [/low-?e\b/g, "lowe"], [/rip ?rap/g, "riprap"], [/blue ?stake/g, "811"],
  [/k-?9/g, "pet"], [/patio covers?/g, "pergola"], [/home ?owners? association/g, "hoa"], [/cool ?tech/g, "cooltech"], [/stimp(meter)?/g, "stimp"],
];

/** Words reps use for the same thing → one word. */
const SAME: string[][] = [
  ["turf", "grass", "synthetic", "artificial", "lawn", "astroturf", "fake"],
  ["paver", "pavers", "paving", "pavestone", "hardscape"],
  ["gravel", "rock", "rocks", "pebble", "landscaperock"],
  ["pet", "dog", "dogs", "puppy", "cat", "animal", "canine"],
  ["urine", "pee", "piss"], ["odor", "smell", "stink", "stinks", "smelly", "odour"],
  ["heat", "hot", "temperature", "temp", "warm", "burn"],
  ["drain", "drainage", "puddle", "pooling", "flood", "flooding", "standing"],
  ["weed", "weeds"], ["warranty", "guarantee", "coverage", "covered", "warrantied"],
  ["price", "cost", "charge", "expensive", "pricing", "priced", "dollar"],
  ["wall", "walls", "block", "blocks"], ["pergola", "ramada", "shade"],
  ["kitchen", "bbq", "barbecue", "grill", "island"], ["light", "lighting", "uplight", "fixture", "lamp", "spotlight"],
  ["irrigation", "sprinkler", "drip", "emitter", "watering"], ["plant", "shrub", "tree", "cactus", "succulent", "bush"],
  ["nail", "stake", "staple", "secure", "securing", "anchor"], ["edge", "edging", "border", "curb", "restraint"],
  ["install", "installation", "installer", "installed"], ["clean", "cleaning", "wash", "rinse", "hose"],
  ["seal", "sealer", "sealant", "sealing"], ["maintain", "maintenance", "care", "upkeep"],
  ["lifespan", "last", "life", "longevity", "durable", "durability"], ["monsoon", "rain", "storm", "haboob"],
  ["melt", "melting", "melted", "warp"], ["fade", "fading", "faded", "discolor", "uv"], ["kid", "child", "children", "toddler"],
  ["permit", "permitting", "city"], ["efflorescence", "chalky", "haze"], ["base", "foundation", "aggregate", "subbase", "subgrade"],
];
const CANON = new Map<string, string>();
for (const group of SAME) for (const w of group) CANON.set(stem(w), stem(group[0]));

function stem(w: string) {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && /(ss|x|ch|sh)es$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  return w;
}

export function words(text: string): string[] {
  let t = text.toLowerCase().replace(/[’']/g, "");
  for (const [re, to] of PHRASES) t = t.replace(re, ` ${to} `);
  return t.split(/[^a-z0-9/]+/).flatMap((w) => w.split("/")).filter((w) => w.length > 1 && !STOP.has(w)).map((w) => { const s = stem(w); return CANON.get(s) ?? s; });
}

/* ───────── Index ───────── */

type Doc = {
  kind: "lesson" | "fact"; id: string; title: string; text: string; course?: string; topic?: string;
  source: "ryze" | "general"; approved: boolean; reviewed: boolean; audience: Audience;
  tf: Map<string, number>; len: number;
};
type Index = { docs: Doc[]; df: Map<string, number>; avgLen: number; at: number };
let cache: Index | null = null;
const TTL = 5 * 60_000;
/** Call after any fact or lesson edit, so this server sees it right away (other servers within 5 minutes). */
export const invalidateKnowledge = () => { cache = null; };

function addTerms(tf: Map<string, number>, text: string, weight: number) {
  let n = 0;
  for (const w of words(text)) { tf.set(w, (tf.get(w) ?? 0) + weight); n++; }
  return n * weight;
}

async function buildIndex(): Promise<Index> {
  const [lessons, facts] = await Promise.all([
    db.academyLesson.findMany({
      where: { module: { course: { status: "published", category: { archived: false } } } },
      select: { id: true, title: true, summary: true, steps: true, approval: true, module: { select: { title: true, course: { select: { title: true, audience: true } } } } },
    }),
    db.onyxFact.findMany({ where: { status: "live" } }),
  ]);
  const docs: Doc[] = [];
  for (const l of lessons) {
    const text = lessonText({ title: l.title, summary: l.summary, steps: asSteps(l.steps) }, { skipPending: true });
    const tf = new Map<string, number>();
    const len = addTerms(tf, l.title, 3) + addTerms(tf, `${l.module.course.title} ${l.module.title}`, 1) + addTerms(tf, text, 1);
    docs.push({ kind: "lesson", id: l.id, title: l.title, text, course: l.module.course.title, source: "ryze", approved: l.approval === "approved", reviewed: true,
      audience: l.module.course.audience as Audience, tf, len });
  }
  for (const f of facts) {
    const tf = new Map<string, number>();
    const len = addTerms(tf, f.question, 3) + addTerms(tf, f.keywords, 2) + addTerms(tf, topicLabel(f.topic), 1) + addTerms(tf, f.answer, 1);
    docs.push({ kind: "fact", id: f.id, title: f.question, text: f.answer, topic: f.topic, source: f.source === "general" ? "general" : "ryze", approved: true,
      reviewed: f.reviewed, audience: f.audience as Audience, tf, len });
  }
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d.tf.keys()) df.set(w, (df.get(w) ?? 0) + 1);
  return { docs, df, avgLen: docs.reduce((n, d) => n + d.len, 0) / Math.max(1, docs.length), at: Date.now() };
}
async function index() {
  if (!cache || Date.now() - cache.at > TTL) cache = await buildIndex();
  return cache;
}

export type KnowledgeHit = { kind: "lesson" | "fact"; id: string; title: string; text: string; course?: string; topic?: string;
  source: "ryze" | "general"; approved: boolean; reviewed: boolean; score: number };

/** Best lessons and facts for a question, for this person's audience. */
export const searchKnowledge = (s: Session, query: string, take = 5) => search(audiencesForSession(s), query, take);

/** Facts Carter may tell a customer: product topics open to everyone, without prices or how Ryze runs things inside. */
export async function customerFacts(query: string, take = 3) {
  const hits = await search(["everyone"], query, 12);
  return hits.filter((h) => h.kind === "fact" && !["business", "ryzeos"].includes(h.topic ?? "") && !/\$|purchase order|RyzeOS|quot(e|ing)|payout|commission/i.test(`${h.title} ${h.text}`))
    .slice(0, take).map((h) => ({ question: h.title, answer: h.text }));
}

async function search(audiences: readonly Audience[], query: string, take: number): Promise<KnowledgeHit[]> {
  await ensureOnyxKnowledge();
  const q = [...new Set(words(query))];
  if (!q.length) return [];
  const ix = await index();
  const allowed = new Set(audiences);
  const N = ix.docs.length, k1 = 1.2, b = 0.75;
  const scored: KnowledgeHit[] = [];
  for (const d of ix.docs) {
    if (!allowed.has(d.audience)) continue;
    let score = 0, matched = 0;
    for (const w of q) {
      const tf = d.tf.get(w);
      if (!tf) continue;
      matched++;
      const n = ix.df.get(w) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.len) / ix.avgLen)));
    }
    if (!matched) continue;
    // Reward covering more of the question, then prefer Ryze's own word over general knowledge.
    score *= 0.6 + 0.4 * (matched / q.length);
    score *= d.source === "ryze" ? (d.approved ? 1.25 : 0.8) : d.reviewed ? 1.1 : 1;
    scored.push({ kind: d.kind, id: d.id, title: d.title, text: d.text, course: d.course, topic: d.topic, source: d.source, approved: d.approved, reviewed: d.reviewed, score });
  }
  scored.sort((a, b2) => b2.score - a.score);
  const top = scored[0]?.score ?? 0;
  // Drop weak tail matches (one common word) so Onyx isn't handed noise.
  return scored.filter((h) => h.score >= top * 0.35).slice(0, take);
}

/* ───────── Questions Onyx couldn't answer ───────── */

export async function logMiss(userId: string | null, question: string) {
  const q = question.trim().slice(0, 500);
  if (!q) return;
  const dup = await db.onyxMiss.findFirst({ where: { resolved: false, question: { equals: q, mode: "insensitive" } }, select: { id: true } });
  if (!dup) await db.onyxMiss.create({ data: { userId, question: q } }).catch((e) => console.error("onyx miss", e));
}

/* ───────── Teach from a document ───────── */

export type DraftFact = { topic: string; question: string; answer: string; keywords: string };

const EXTRACT = `You turn company documents (spec sheets, supplier guides, install manuals, price sheets, notes) into short knowledge-base facts for Onyx, the assistant that answers questions from sales reps and crews at Ryze Outdoor Creations (artificial turf, pavers, gravel, walls, pergolas, BBQ islands, fire features, lighting, irrigation and plants in Arizona).

Write each fact as:
- question: the way a rep would ask it, short (e.g. "What is the pile height of Legacy 110?")
- answer: 1 to 4 plain sentences with the exact facts, numbers and names from the document. Never add anything that isn't in the document.
- topic: one of turf, pavers, gravel, walls, pergolas, kitchens, fire, lighting, irrigation, plants, arizona, business
- keywords: other words a rep might use, space separated

Cover every useful fact (specs, sizes, colors, warranties, care, install steps, limits). Skip marketing fluff, legal boilerplate and anything about a different company's internal pricing. Reply with only a JSON array of objects with keys topic, question, answer, keywords. At most 60 facts.`;

/** Reads pasted text and/or a PDF or photo and suggests facts (saved as drafts for review). */
export async function extractFacts(userId: string, input: { text?: string; file?: { mime: string; data: Buffer } }): Promise<{ facts: DraftFact[] } | { error: string }> {
  if (!process.env.ANTHROPIC_API_KEY) return { error: "AI isn't set up yet (the Anthropic API key is missing)." };
  if (!(await getSetting("ai.enabled"))) return { error: "AI is turned off right now. Turn it on in Settings > AI assistant." };
  if ((await monthSpend()) >= (Number(await getSetting("ai.monthlyBudget")) || 0)) return { error: "AI has reached this month's spending limit (Settings > AI assistant)." };
  const content: Anthropic.ContentBlockParam[] = [];
  if (input.file) {
    const b64 = input.file.data.toString("base64");
    if (input.file.mime === "application/pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: b64 } });
    else if (/^image\/(jpeg|png|webp|gif)$/.test(input.file.mime)) content.push({ type: "image", source: { type: "base64", media_type: input.file.mime as "image/jpeg", data: b64 } });
    else if (input.file.mime.startsWith("text/")) content.push({ type: "text", text: input.file.data.toString("utf8").slice(0, 120_000) });
    else return { error: "Upload a PDF, a photo, or a text file." };
  }
  if (input.text?.trim()) content.push({ type: "text", text: input.text.trim().slice(0, 120_000) });
  if (!content.length) return { error: "Paste some text or pick a file first." };
  content.push({ type: "text", text: "Turn this into Onyx knowledge-base facts. JSON array only." });

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 24_000);
  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0 });
    const msg = await client.messages.create({ model: DEEP_MODEL, max_tokens: 8000, system: EXTRACT, messages: [{ role: "user", content }] }, { signal: abort.signal });
    await db.aiUsage.create({ data: { userId, model: msg.model, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens,
      cacheReadTokens: msg.usage.cache_read_input_tokens ?? 0, cacheWriteTokens: msg.usage.cache_creation_input_tokens ?? 0, toolCalls: 0,
      costMicros: costMicros(msg.model, msg.usage as unknown as Anthropic.Beta.BetaUsage) } }).catch((e) => console.error("onyx extract usage", e));
    const raw = msg.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("");
    const json = raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1);
    const arr = JSON.parse(json || "[]") as Partial<DraftFact>[];
    const facts = arr.filter((f) => f.question && f.answer).slice(0, 60).map((f) => ({
      topic: isTopic(String(f.topic)) ? String(f.topic) : "business", question: String(f.question).slice(0, 300), answer: String(f.answer).slice(0, 3000), keywords: String(f.keywords ?? "").slice(0, 300),
    }));
    return facts.length ? { facts } : { error: "I couldn't find facts to pull out of that. Try a clearer file or paste the text." };
  } catch (e) {
    if (abort.signal.aborted) return { error: "That document is too long to read in one go. Try a few pages at a time, or paste the important part." };
    console.error("onyx extract", e);
    return { error: "Reading the document failed. Try again." };
  } finally {
    clearTimeout(timer);
  }
}

export const factData = (f: { topic: string; question: string; answer: string; keywords?: string; audience?: string }): Pick<Prisma.OnyxFactCreateInput, "topic" | "question" | "answer" | "keywords" | "audience"> => ({
  topic: isTopic(f.topic) ? f.topic : "business", question: f.question.trim().slice(0, 300), answer: f.answer.trim().slice(0, 4000),
  keywords: (f.keywords ?? "").trim().slice(0, 300), audience: ["everyone", "team", "managers"].includes(f.audience ?? "") ? f.audience! : "everyone",
});
