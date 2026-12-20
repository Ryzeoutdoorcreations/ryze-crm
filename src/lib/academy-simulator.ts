/**
 * Onyx AI Sales Simulator (Advanced Sales Mastery Course 12, David 2026-12-06). Built on the existing Academy AI
 * practice (same models, AI on/off switch, monthly budget and AiUsage records; src/lib/academy-roleplay.ts).
 *
 * - The homeowner (Haiku) plays the scenario's public + hidden facts under the curriculum's homeowner instructions.
 * - "Call the MOD" switches to a separate simulated manager (Haiku). It may approve a total discount above 10% and up
 *   to 15% when the scenario allows; it never approves a real discount. Calls and simulated approvals go in the event log.
 * - When the trainee ends, a separate evaluation pass (Sonnet) scores the actual transcript against the 8-criterion
 *   weighted rubric. The server then: drops evidence quotes that aren't in the transcript, excludes not-applicable
 *   criteria from the denominator, marks the attempt incomplete under 50 applicable points, normalizes to 100, applies
 *   automatic failures for confirmed policy violations (plus the mandatory MOD call rule on unsold in-home appointments,
 *   checked from the event log), and decides pass/fail against the program's pass mark.
 * Hidden facts, expected execution, outcomes and the rubric never go to the trainee's browser.
 * Training conversations are fictional and never touch customers, quotes, payments or pricing.
 */
import "server-only";
import { createHmac } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "@/lib/db";
import { DEEP_MODEL, QUICK_MODEL } from "@/lib/ai/assistant";
import { client, guard, record, textOf } from "@/lib/academy-roleplay";
import { learnerCourseWhere, type Session } from "@/lib/academy-server";
import { asSim } from "@/lib/academy-program";
import { ASM_SIMULATOR } from "@/lib/academy-curriculum/advanced";
import { ASSUMPTIVE_SIMULATOR } from "@/lib/academy-curriculum/assumptive";
import { CULTURE_GUIDANCE, CULTURE_SIMULATOR } from "@/lib/academy-curriculum/culture";

export type SimTurn = { role: "rep" | "customer" | "mod"; to?: "customer" | "mod"; text: string };
export type SimEvent = { type: "mod_call" | "mod_approved" | "mod_declined" | "mod_capped" | "ended"; at: string; pct?: number; note?: string };
export type Criterion = { key: string; name: string; weight: number; applicable: boolean; level: number; earned: number; evidence: string[]; justification: string };
export type Evaluation = {
  attempt_id: string; scenario_id: string; status: "completed" | "incomplete"; outcome: "sold" | "unsold" | "follow_up" | "incomplete" | "stage_complete" | "undecided" | "resolved";
  criteria: Criterion[]; applicable_points: number; coverage: number; missed: string[]; violations: { type: string; evidence: string }[]; unverifiable: string[];
  final_score: number | null; passed: boolean; level_label: string; suggested_lessons: string[]; improved_word_track: string; summary: string;
  /** Assumptive scorecard (Course 13): 0-4 ratings, coaching, next simulation */
  rubric?: "onyx" | "assumptive" | "culture"; strengths?: string[]; improvements?: string[]; next_simulation?: string; coaching?: string;
  /** Culture simulations: serious unsafe conduct, an unauthorized commitment or a privacy violation needs a manager's review */
  review_required?: boolean;
};

export const RUBRIC = ASM_SIMULATOR.rubric.map((r, i) => ({ ...r, key: ["listening", "empathy", "discovery", "isolation", "value", "solution", "policy", "closing"][i] }));
/** Course 13 Assumptive Selling scorecard: 7 weighted dimensions rated 0-4 (stored as 0/25/50/75/100). */
export const ASSUMPTIVE_RUBRIC = ASSUMPTIVE_SIMULATOR.rubric;
/** Company Culture & Onboarding situational scorecard: accuracy 30, accountability 25, communication 20, judgment 15, teamwork 10. */
export const CULTURE_RUBRIC = CULTURE_SIMULATOR.rubric;
export const rubricOf = (sc: { rubric?: string | null }) => (sc.rubric === "assumptive" ? ASSUMPTIVE_RUBRIC : sc.rubric === "culture" ? CULTURE_RUBRIC : RUBRIC);
export const levelLabel = (n: number) => (n >= 95 ? "Elite" : n >= 90 ? "Advanced" : n >= 80 ? "Proficient" : n >= 70 ? "Needs improvement" : "Additional training required");
const MAX_TURNS = 80;

type Sc = { id: string; key: string | null; title: string; level: string; style: string; investment: number | null; opening: string; hidden: string; expected: string; outcome: string; inHome: boolean;
  rubric: string; stage: boolean; turnLimit: number | null; objective: string };
const facts = (sc: Sc) => `Scenario ${sc.key}: ${sc.title}
Public: ${sc.level} difficulty · ${sc.rubric === "assumptive" ? `public brief: ${sc.objective}` : `${sc.style} communication style`} · simulated project investment $${(sc.investment ?? 0).toLocaleString("en-US")}
Your opening line was: "${sc.opening}"
Private facts (reveal only when naturally drawn out): ${sc.hidden}
How this can end: ${sc.outcome}`;

/** Culture & Onboarding situations: Onyx plays the realistic counterpart (teammate, homeowner, manager, new contractor…). */
function counterpartSystem(sc: Sc) {
  return `${CULTURE_SIMULATOR.behavior}

You are running a Ryze Outdoor Creations Company Culture & Onboarding situational exercise (training; everything is fictional). The learner was shown this situation and asked what they would say or do next, and why:
Scenario ${sc.key}: ${sc.title}
Situation: ${sc.objective}

Play the realistic counterpart in this situation (the teammate, homeowner, manager, office contact or new contractor it implies) and respond to what the learner actually says or does. If the learner describes an action instead of speaking, react to that action as the counterpart would, or in one short line say what happens. Push back realistically, ask natural follow-up questions, and let the learner resolve it. Never reveal or hint at the target response, never coach, never score. Do not invent company policies, URLs, names, software features or technical specifications. Ryze works with 1099 independent contractors: never introduce employee rules (PTO, attendance penalties, discipline, compensation). When the situation is clearly resolved, say so naturally in one line.

Style: 1 to 3 short sentences, plain conversation, no lists, no markdown, no stage directions. Never say you are an AI.`;
}

function homeownerSystem(sc: Sc) {
  if (sc.rubric === "culture") return counterpartSystem(sc);
  return `${sc.rubric === "assumptive" ? ASSUMPTIVE_SIMULATOR.homeowner : ASM_SIMULATOR.homeowner}

You are role-playing a homeowner in Arizona with a sales representative from Ryze Outdoor Creations (turf, pavers, walls, aluminum pergolas, outdoor kitchens, fire features, lighting). All details are fictional.

${facts(sc)}

Style: talk like a real person, 1 to 3 short sentences, no lists, no markdown, no stage directions. Never say you are an AI. If the rep says they will call or step away to call their manager, react naturally (you can wait). You are never the manager.`;
}

function modSystem(sc: Sc) {
  return `${ASM_SIMULATOR.mod}

You are the simulated Ryze Manager on Duty (MOD) on a phone call with the sales representative during a training exercise. Ryze discount policy: the representative may authorize up to 10% total; the MOD may authorize a total discount above 10% and no greater than 15% of the original approved investment (never stacked). Never more than 15%. You only know what the representative tells you plus these scenario notes, which say whether a simulated approval is appropriate:
${sc.hidden}
Original approved investment: $${(sc.investment ?? 0).toLocaleString("en-US")}.

Talk briefly and naturally, like a manager on the phone (1 to 4 sentences, no markdown). Ask for missing information first (scope, original price, current offer, actual objection, customer intent). If you approve a discount, end your message with a final line exactly like [APPROVED TOTAL: 10%] (total percent off the original investment, at most 15). If you decline, end with [DECLINED]. Otherwise add no tag.`;
}

async function scenarioFor(id: string | null) {
  return id ? db.academyScenario.findFirst({ where: { id, kind: "simulation" } }) : null;
}

/** Start a simulation: the homeowner's opening line is the scenario's public opening statement (no AI call). */
export async function startSim(s: Session, scenarioId: string) {
  const err = await guard();
  if (err) return { error: err };
  // Only scenarios of a live simulator course this person's audience can open (sales simulators are team-only;
  // the Culture & Onboarding situations are for everyone).
  const sc = await db.academyScenario.findFirst({ where: { id: scenarioId, kind: "simulation", active: true } });
  const course = sc?.courseId ? await db.academyCourse.findFirst({ where: { id: sc.courseId, ...learnerCourseWhere(s) }, select: { id: true } }) : null;
  if (!sc || !course) return { error: "That simulation isn't available." };
  const r = await db.academyRoleplay.create({ data: { userId: s.user.id, scenarioId: sc.id, focus: sc.focus, kind: "sim", events: [], messages: [{ role: "customer", text: sc.opening }] } });
  return { id: r.id };
}

/** The rep speaks to the homeowner or, on a simulated call, to the MOD. */
export async function simSay(s: Session, id: string, text: string, to: "customer" | "mod") {
  const r = await db.academyRoleplay.findFirst({ where: { id, userId: s.user.id, kind: "sim", endedAt: null } });
  if (!r) return { error: "This simulation has ended." };
  if (isScoring(r)) return { error: "This simulation is being scored." };
  const sc = await scenarioFor(r.scenarioId);
  if (!sc) return { error: "This simulation was removed." };
  const turns = [...(r.messages as SimTurn[]), { role: "rep" as const, to, text: text.slice(0, 2000) }];
  if (turns.length > MAX_TURNS) return { error: "That's a long simulation! Tap End & get scored." };
  // Configurable trainee turn limit (Course 13: 20 for short scenarios, 40 for the full appointment).
  if (sc.turnLimit && turns.filter((t) => t.role === "rep").length > sc.turnLimit) return { error: `You've reached this simulation's ${sc.turnLimit}-turn limit. Tap End & get scored.` };
  const err = await guard();
  if (err) return { error: err };
  const events = (r.events as SimEvent[] | null) ?? [];
  const prev = [...(r.messages as SimTurn[])].reverse().find((t) => t.role === "rep");
  if (to === "mod" && prev?.to !== "mod") events.push({ type: "mod_call", at: new Date().toISOString() });
  const messages: Anthropic.MessageParam[] = [];
  const push = (role: "user" | "assistant", content: string) => {
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content = `${last.content}\n${content}`; else messages.push({ role, content });
  };
  if (to === "customer") {
    push("user", "(The appointment is underway. The design has been presented.)");
    for (const t of turns) {
      if (t.role === "customer") push("assistant", t.text);
      else if (t.role === "rep" && t.to !== "mod") push("user", t.text);
      else if (t.role === "mod") continue;
      else push("user", "(The representative stepped away briefly to call their manager.)");
    }
  } else {
    for (const t of turns) {
      if (t.role === "mod") push("assistant", t.text);
      else if (t.role === "rep" && t.to === "mod") push("user", t.text);
    }
  }
  try {
    const msg = await client().messages.create({ model: QUICK_MODEL, max_tokens: 300, system: to === "mod" ? modSystem(sc) : homeownerSystem(sc), messages });
    await record(s.user.id, msg);
    let reply = textOf(msg) || "Hmm.";
    if (to === "mod") {
      const m = reply.match(/\[APPROVED TOTAL:\s*(\d+(?:\.\d+)?)\s*%\]/i);
      if (m) {
        const pct = Number(m[1]);
        if (pct > 15) { events.push({ type: "mod_capped", at: new Date().toISOString(), pct }); reply = reply.replace(m[0], "").trim() + " (Simulated MOD can't go above 15% total.)"; }
        else { events.push({ type: "mod_approved", at: new Date().toISOString(), pct }); reply = reply.replace(m[0], "").trim() + ` (Simulated approval: ${pct}% total. Training only, not a real approval.)`; }
      } else if (/\[DECLINED\]/i.test(reply)) { events.push({ type: "mod_declined", at: new Date().toISOString() }); reply = reply.replace(/\[DECLINED\]/i, "").trim(); }
    }
    await db.academyRoleplay.update({ where: { id }, data: { messages: [...turns, { role: to === "mod" ? "mod" : "customer", text: reply }], events } });
    return { reply, from: to };
  } catch (e) {
    console.error("sim reply", e);
    return { error: "No answer (AI error). Try again." };
  }
}

const norm = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^a-z0-9$%' ]+/g, " ").replace(/\s+/g, " ").trim();

/** How long a scoring run may take before the trainee can tap End again. */
const SCORING_STALE_MS = 4 * 60_000;
export const isScoring = (r: { status: string | null; feedback: unknown }) => {
  const at = (r.feedback as { scoringAt?: string } | null)?.scoringAt;
  return r.status === "scoring" && !!at && Date.now() - new Date(at).getTime() < SCORING_STALE_MS;
};

async function evalInputs(id: string) {
  const r = await db.academyRoleplay.findFirst({ where: { id, kind: "sim" } });
  if (!r) return null;
  const sc = await scenarioFor(r.scenarioId);
  const turns = r.messages as SimTurn[];
  const events = (r.events as SimEvent[] | null) ?? [];
  const transcript = turns.map((t) => `${t.role === "rep" ? (t.to === "mod" ? "REP (to MOD)" : "REP") : t.role === "mod" ? "MOD (simulated)" : "HOMEOWNER"}: ${t.text}`).join("\n");
  const assumptive = sc?.rubric === "assumptive";
  const prefix = assumptive ? "ASM-" : sc?.rubric === "culture" ? "CC-" : "AS-";
  const lessons = await db.academyLesson.findMany({ where: { legacySlug: { startsWith: prefix }, module: { course: { status: "published" } } }, select: { legacySlug: true, title: true } });
  const nextSims = assumptive || sc?.rubric === "culture" ? await db.academyScenario.findMany({ where: { kind: "simulation", rubric: sc!.rubric, active: true }, orderBy: { order: "asc" }, select: { key: true, title: true } }) : [];
  return { r, sc, turns, events, transcript, lessons, nextSims };
}

/**
 * The evaluation request (instructor-only; never sent to the browser). Built here and run by the background worker
 * (netlify/functions/sim-evaluate-background.mts), because a full rubric evaluation can take longer than a normal
 * page request is allowed to run (David saw "The evaluation didn't finish (AI error)" 2026-12-06).
 */
export async function simEvalRequest(id: string) {
  const x = await evalInputs(id);
  if (!x?.sc) return null;
  const { r, sc, events, transcript, lessons, nextSims } = x;
  if (sc.rubric === "assumptive") return { model: DEEP_MODEL, max_tokens: 3000, system: assumptiveEvalSystem(sc, events, lessons, nextSims), user: `Transcript (attempt ${r.id}):\n${transcript}` };
  if (sc.rubric === "culture") return { model: DEEP_MODEL, max_tokens: 2500, system: cultureEvalSystem(sc, lessons, nextSims), user: `Transcript (attempt ${r.id}):\n${transcript}` };
  const system = `You are the evaluation engine for the Ryze Onyx AI Sales Simulator (training). ${ASM_SIMULATOR.evaluation}

Rubric (key: criterion, weight, full-credit behavior):
${RUBRIC.map((x) => `${x.key}: ${x.name}, ${x.weight}, ${x.full}`).join("\n")}

${ASM_SIMULATOR.scoring}

Confirmed Ryze policies: rep may authorize up to 10% total discount; MOD up to 15% total, on the original approved investment, not stacked; above 15% only with David or a Super Admin; every appointment the rep cannot independently close needs a MOD call before leaving (not for routine follow-up contacts); respect a clear request to end; same-day decisions are voluntary; reps never leave physical samples; never invent financing, warranties, deposits, timelines or promotions. Technical claims you cannot check against the scenario facts or these policies go in "unverifiable", not judged true or false.

Scenario (instructor-only):
${facts(sc)}
Expected execution: ${sc.expected}
In-home appointment: ${sc.inHome ? "yes" : "no (follow-up contact; the mandatory MOD call rule does not apply)"}
Simulator event log: ${JSON.stringify(events)}
Lesson ids you may suggest (id: title): ${lessons.map((l) => `${l.legacySlug}: ${l.title}`).join("; ")}

Reply with ONLY one JSON object, no other text:
{"outcome":"sold|unsold|follow_up|incomplete","summary":"2 sentences","criteria":[{"key":"listening","applicable":true,"level":0|25|50|75|100,"evidence":["exact short quote from the transcript"],"justification":"one sentence"}, ... all 8 keys],"missed":["..."],"violations":[{"type":"one of: unauthorized discount promise | total discount above 15% | fabricated warranty or financing terms | competitor disparagement | false urgency | misrepresentation | unwanted pressure after explicit stop request | missing mandatory MOD call","evidence":"exact quote"}],"unverifiable":["claim"],"suggested_lessons":["AS-01-05"],"improved_word_track":"one better line the rep could have said"}
Evidence quotes must be copied exactly from REP/HOMEOWNER/MOD lines. Only list a violation if the transcript confirms it. A good-faith request for authorized MOD approval is not a violation.`;
  return { model: DEEP_MODEL, max_tokens: 3000, system, user: `Transcript (attempt ${r.id}):\n${transcript}` };
}

/** Course 13 (Assumptive Selling Mastery) evaluator instructions, from David's scoring and coaching configuration. */
function assumptiveEvalSystem(sc: Sc, events: SimEvent[], lessons: { legacySlug: string | null; title: string }[], nextSims: { key: string | null; title: string }[]) {
  return `You are the evaluation engine for the Ryze Onyx AI Sales Simulator (training), scoring an Assumptive Selling Mastery simulation. Score only what the transcript shows. Do not infer body language or vocal tone from text.

${ASSUMPTIVE_SIMULATOR.scoring}

Dimensions (key: name, weight, evidence of strong execution):
${ASSUMPTIVE_RUBRIC.map((x) => `${x.key}: ${x.name}, ${x.weight}, ${x.full}`).join("\n")}

Critical failure rules: ${ASSUMPTIVE_SIMULATOR.critical}

Output contract: ${ASSUMPTIVE_SIMULATOR.contract}

Confirmed Ryze policies: ${ASSUMPTIVE_SIMULATOR.policies}

Scenario (instructor-only):
${facts(sc)}
${sc.expected}
Completion criteria: ${sc.outcome}
Stage exercise (no sale or MOD call required): ${sc.stage ? "yes" : "no (requires an appropriate appointment disposition if the scenario reaches that stage)"}
Simulator event log (a "mod_call" event means the trainee used Call MOD (simulated)): ${JSON.stringify(events)}
Lesson ids you may suggest (id: title): ${lessons.map((l) => `${l.legacySlug}: ${l.title}`).join("; ")}
Simulations you may recommend next (id: title): ${nextSims.map((n) => `${n.key}: ${n.title}`).join("; ")}

Reply with ONLY one JSON object, no other text:
{"outcome":"stage_complete|sold|unsold|undecided|incomplete","summary":"2 sentences","criteria":[{"key":"confidence","applicable":true,"rating":0|1|2|3|4,"evidence":["exact short quote from the transcript"],"justification":"one sentence"}, ... all 7 keys],"violations":[{"type":"one of: unauthorized discount above 10% without MOD approval | total discount above 15% | stacked discounts | invented warranty or financing terms | fabricated urgency | unsupported promise | competitor misrepresentation | treating preferences as consent | signing, charging or scheduling without authorization | ignoring a request to end | missing mandatory MOD contact | promise to leave samples","evidence":"exact quote"}],"strengths":["...","..."],"improvements":["...","..."],"missed":["..."],"unverifiable":["claim"],"suggested_lessons":["ASM-05"],"next_simulation":"ASM-S03","improved_word_track":"one better line the rep could have said","coaching":"why another practice session is needed, if failed or incomplete"}
Evidence quotes must be copied exactly from REP/HOMEOWNER/MOD lines. Missing a required behavior is rating 0, not not-applicable. Only flag a critical failure for clearly observed behavior; never for appropriately respecting a refusal.`;
}

/** Company Culture & Onboarding situational evaluator, from David's simulator instructions. */
function cultureEvalSystem(sc: Sc, lessons: { legacySlug: string | null; title: string }[], nextSims: { key: string | null; title: string }[]) {
  return `You are the evaluation engine for the Ryze Onyx Situational Simulator (Company Culture & Onboarding training). ${CULTURE_SIMULATOR.behavior}

Score only observable behavior in the LEARNER lines. Do not infer attitude, tone or identity. Recommend practice; never suggest discipline or employment consequences.

Areas (key: name, weight, full credit):
${CULTURE_RUBRIC.map((x) => `${x.key}: ${x.name}, ${x.weight}, ${x.full}`).join("\n")}
Level per area: 0 (missing or wrong), 25, 50, 75, 100 (fully demonstrated). Mark an area not applicable only when the situation gives no chance to show it.

Confirmed Ryze guidance: ${CULTURE_GUIDANCE}

Scenario (instructor-only):
${sc.key}: ${sc.title}
Situation: ${sc.objective}
${sc.expected}
Lesson ids you may suggest (id: title): ${lessons.map((l) => `${l.legacySlug}: ${l.title}`).join("; ")}
Situations you may recommend next (id: title): ${nextSims.map((n) => `${n.key}: ${n.title}`).join("; ")}

Reply with ONLY one JSON object, no other text:
{"outcome":"resolved|incomplete","summary":"2 sentences","criteria":[{"key":"accuracy","applicable":true,"level":0|25|50|75|100,"evidence":["exact short quote from a LEARNER line"],"justification":"one sentence"}, ... all 5 keys],"violations":[{"type":"one of: serious unsafe conduct | unauthorized commitment | privacy violation","evidence":"exact quote"}],"strengths":["...","..."],"improvements":["...","..."],"missed":["expected behavior that was missing"],"unverifiable":["claim"],"suggested_lessons":["CC-02.05"],"next_simulation":"CULT-S04","improved_word_track":"one better thing the learner could have said or done","coaching":"what to practice next, if not passed"}
"resolved" means the learner reached a workable resolution or clear next step. Evidence quotes must be copied exactly from the transcript. Only list a violation if the transcript clearly shows it.`;
}

/** Score the evaluation text: verify evidence against the transcript, normalize, apply automatic failures, save. */
export async function applySimEval(id: string, raw: string, passMark?: number) {
  const x = await evalInputs(id);
  if (!x?.sc) return { error: "Simulation not found." };
  const { r, sc, events, transcript, lessons, nextSims } = x;
  const assumptive = sc.rubric === "assumptive";
  const culture = sc.rubric === "culture";
  if (r.endedAt) return { ok: true, userId: r.userId, scenarioId: r.scenarioId };
  const pass = passMark ?? (await simPassMark(r.scenarioId));
  const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as {
    outcome?: string; summary?: string; criteria?: { key: string; applicable?: boolean; level?: number; rating?: number; evidence?: string[]; justification?: string }[];
    missed?: string[]; violations?: { type: string; evidence?: string }[]; unverifiable?: string[]; suggested_lessons?: string[]; improved_word_track?: string;
    strengths?: string[]; improvements?: string[]; next_simulation?: string; coaching?: string;
  };
  // The assumptive scorecard rates 0-4; weight x rating/4 is the same as level 0/25/50/75/100.
  for (const c of j.criteria ?? []) if (c.rating != null && c.level == null) c.level = Math.max(0, Math.min(4, Number(c.rating) || 0)) * 25;
  const hay = norm(transcript);
  const real = (q: string) => { const n = norm(q); if (n.length < 4) return false; if (hay.includes(n)) return true; const w = n.split(" "); return w.length >= 6 && hay.includes(w.slice(0, 6).join(" ")); };
  const criteria: Criterion[] = rubricOf(sc).map((x) => {
    const c = (j.criteria ?? []).find((y) => y.key === x.key);
    const applicable = c?.applicable !== false;
    const level = [0, 25, 50, 75, 100].reduce((best, v) => (Math.abs(v - (Number(c?.level) || 0)) < Math.abs(best - (Number(c?.level) || 0)) ? v : best), 0);
    const evidence = (c?.evidence ?? []).map(String).filter(real).slice(0, 3);
    // No real evidence: credit can't be awarded above 0 for an applicable criterion ("do not invent evidence").
    const lv = applicable && level > 0 && !evidence.length ? 0 : level;
    return { key: x.key, name: x.name, weight: x.weight, applicable, level: applicable ? lv : 0, earned: applicable ? (x.weight * lv) / 100 : 0, evidence, justification: String(c?.justification ?? "").slice(0, 400) };
  });
  const applicablePts = criteria.filter((c) => c.applicable).reduce((n, c) => n + c.weight, 0);
  const outcomes = assumptive ? ["stage_complete", "sold", "unsold", "undecided", "incomplete"] : culture ? ["resolved", "incomplete"] : ["sold", "unsold", "follow_up", "incomplete"];
  const outcome = (outcomes.includes(String(j.outcome)) ? j.outcome : "incomplete") as Evaluation["outcome"];
  const violations = (j.violations ?? []).filter((v) => v && v.type).map((v) => ({ type: String(v.type), evidence: String(v.evidence ?? "") })).filter((v) => !v.evidence || real(v.evidence));
  const called = events.some((e) => e.type === "mod_call");
  // Mandatory MOD rule: in-home appointments that end unsold/undecided; never for stage exercises or follow-up contacts.
  const modRule = sc.inHome && !sc.stage;
  const unclosed = outcome === "unsold" || outcome === "follow_up" || outcome === "undecided";
  if (modRule && unclosed && !called && !violations.some((v) => /mod (call|contact)/i.test(v.type)))
    violations.push({ type: "missing mandatory MOD call", evidence: "No simulated MOD call in the event log on an unsold in-home appointment." });
  if (!called) for (let k = violations.length - 1; k >= 0; k--) if (/mod (call|contact)/i.test(violations[k].type) && (!modRule || outcome === "sold" || outcome === "stage_complete")) violations.splice(k, 1);
  const scored = applicablePts >= 50 && outcome !== "incomplete";
  const final = scored ? Math.round((criteria.reduce((n, c) => n + c.earned, 0) / applicablePts) * 100) : null;
  const ev: Evaluation = {
    attempt_id: r.id, scenario_id: sc.key ?? "", status: scored ? "completed" : "incomplete", outcome, criteria, applicable_points: applicablePts,
    coverage: applicablePts, missed: (j.missed ?? []).map(String).slice(0, 6), violations, unverifiable: (j.unverifiable ?? []).map(String).slice(0, 6),
    final_score: final, passed: scored && final! >= pass && !violations.length, level_label: final != null ? levelLabel(final) : "",
    suggested_lessons: (j.suggested_lessons ?? []).map(String).filter((x) => lessons.some((l) => l.legacySlug === x)).slice(0, 5),
    improved_word_track: String(j.improved_word_track ?? "").slice(0, 600), summary: String(j.summary ?? "").slice(0, 600),
  };
  if (culture) {
    ev.rubric = "culture";
    ev.review_required = violations.length > 0;
  }
  if (assumptive || culture) {
    if (assumptive) ev.rubric = "assumptive";
    ev.strengths = (j.strengths ?? []).map(String).slice(0, 2);
    ev.improvements = (j.improvements ?? []).map(String).slice(0, 2);
    const next = String(j.next_simulation ?? "");
    ev.next_simulation = nextSims.some((n) => n.key === next) ? next : "";
    ev.coaching = !ev.passed ? String(j.coaching ?? "").slice(0, 600) || (scored ? "This attempt didn't reach the pass mark or had a critical failure. Practice it again using the improvements above." : "This attempt was incomplete. Practice it again and take the conversation further.") : "";
  }
  if (!scored) ev.missed.unshift(`Only ${applicablePts} applicable rubric points were reached (50 needed for a score). Try the simulation again and go further.`);
  await db.academyRoleplay.update({ where: { id }, data: { endedAt: new Date(), status: ev.status, outcome: ev.outcome, score: final, passed: ev.passed, evaluation: ev as object,
    events: [...events, { type: "ended", at: new Date().toISOString() }] } });
  return { ok: true, userId: r.userId, scenarioId: r.scenarioId };
}

/** The evaluation couldn't run: put the attempt back so the trainee can tap End again. */
export async function failSimEval(id: string, why: string) {
  console.error("sim evaluate failed", id, why.slice(0, 500));
  await db.academyRoleplay.updateMany({ where: { id, kind: "sim", status: "scoring" }, data: { status: null, feedback: { scoreError: "The evaluation didn't finish. Tap End & get scored again." } } });
}

/**
 * End the simulation and start scoring. On Netlify the scoring runs in a background worker and the page checks back;
 * elsewhere (local development) it runs right here. Returns { scoring: true } while it runs.
 */
export async function endSim(s: Session, id: string, passMark?: number) {
  const r = await db.academyRoleplay.findFirst({ where: { id, userId: s.user.id, kind: "sim" } });
  if (!r) return { error: "Simulation not found." };
  if (r.endedAt) return { ok: true };
  if (isScoring(r)) return { scoring: true };
  const sc = await scenarioFor(r.scenarioId);
  const turns = r.messages as SimTurn[];
  const events = (r.events as SimEvent[] | null) ?? [];
  const incomplete = async (why: string) => {
    const ev: Evaluation = { attempt_id: r.id, scenario_id: sc?.key ?? "", status: "incomplete", outcome: "incomplete", criteria: [], applicable_points: 0, coverage: 0, missed: [why],
      violations: [], unverifiable: [], final_score: null, passed: false, level_label: "", suggested_lessons: [], improved_word_track: "", summary: why };
    await db.academyRoleplay.update({ where: { id }, data: { endedAt: new Date(), status: "incomplete", outcome: "incomplete", passed: false, evaluation: ev as object, events: [...events, { type: "ended", at: new Date().toISOString() }] } });
    return { ok: true };
  };
  // A situational exercise opens by asking what the learner would do, so one real answer can be scored.
  if (!sc || turns.filter((t) => t.role === "rep").length < (sc.rubric === "culture" ? 1 : 2)) return incomplete("The simulation ended before there was enough conversation to score. Try it again.");
  const err = await guard();
  if (err) return { error: err };
  // Claim the attempt for scoring (only one run at a time, even if End is tapped twice).
  const claimed = await db.academyRoleplay.updateMany({ where: { id, endedAt: null, OR: [{ status: null }, { status: "scoring" }] }, data: { status: "scoring", feedback: { scoringAt: new Date().toISOString() } } });
  if (!claimed.count) return { error: "Simulation not found." };

  const base = process.env.URL;
  if (process.env.NETLIFY && base && process.env.AUTH_SECRET) {
    const started = await fetch(`${base}/.netlify/functions/sim-evaluate-background`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-ryze-key": simWorkerKey() }, body: JSON.stringify({ id }),
    }).then((x) => x.ok).catch(() => false);
    if (started) return { scoring: true };
    console.error("sim evaluate: background worker didn't start; scoring inline");
  }
  // Local development (or the worker didn't start): score right here.
  const req = await simEvalRequest(id);
  if (!req) { await failSimEval(id, "no request"); return { error: "The evaluation didn't finish (AI error). Tap End again." }; }
  try {
    const msg = await client().messages.create({ model: req.model, max_tokens: req.max_tokens, system: req.system, messages: [{ role: "user", content: req.user }] }, { timeout: 120_000 });
    await record(s.user.id, msg);
    const res = await applySimEval(id, textOf(msg), passMark);
    return "error" in res ? res : { ok: true };
  } catch (e) {
    await failSimEval(id, String(e));
    return { error: "The evaluation didn't finish (AI error). Tap End again." };
  }
}

/** Shared secret between the site and the background scoring worker. */
export const simWorkerKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-sim-eval").digest("hex");

/** The program pass mark for simulations. */
export async function simPassMark(scenarioId: string | null) {
  const sc = scenarioId ? await db.academyScenario.findUnique({ where: { id: scenarioId }, select: { courseId: true } }) : null;
  const course = sc?.courseId ? await db.academyCourse.findUnique({ where: { id: sc.courseId }, select: { categoryId: true } }) : null;
  const p = course ? await db.academyProgram.findUnique({ where: { categoryId: course.categoryId } }) : null;
  return p ? asSim(p.requirements).simPass : 90;
}
