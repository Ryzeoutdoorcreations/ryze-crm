/**
 * Small helpers for writing the Product Knowledge & Installation Standards curriculum (David 2026-12-06).
 * Lesson text comes from David's master curriculum only. Each lesson gets one knowledge check:
 * the question, the right answer, three wrong answers (all clearly wrong by the curriculum) and why.
 */
import type { SeedLesson, SeedModule } from "../academy-seed-content";
import { RYZE_STANDARD } from "../academy";

export type Check = [question: string, right: string, wrong1: string, wrong2: string, wrong3: string, why: string];

/** Right answer always stored first (answer 0); the lesson page shuffles the order for every learner. */
const quiz = ([q, right, w1, w2, w3, why]: Check) => ({ questions: [{ q, choices: [right, w1, w2, w3], answer: 0, explain: why }] });

const summaryOf = (body: string) => {
  const first = body.replace(/\*\*/g, "").split(/\n/)[0].trim();
  const m = first.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : first).trim().slice(0, 160);
};

/**
 * A lesson. `body` = the lesson text (blank line = new paragraph, "- " bullets, "| a | b |" tables).
 * `std` = The Ryze Standard box (approved company procedure), when the curriculum gives one.
 * `more` = extra steps (e.g. a spec table or a link to the Design section).
 */
export function L(emoji: string, title: string, body: string, check: Check, std?: string, more: SeedLesson["steps"] = []): SeedLesson {
  const text = std ? `${body}\n\n${RYZE_STANDARD} ${std}` : body;
  return { title, emoji, summary: summaryOf(body), minutes: 2, approval: "approved", steps: [{ title: "", body: text }, ...more], quiz: quiz(check) };
}

export const M = (title: string, lessons: SeedLesson[], summary = ""): SeedModule => ({ title, summary, lessons });

/** Link to the RyzeOS Design section (approved colors, finishes and selections live there). */
export const DESIGN = { title: "Approved selections", body: "Approved colors, finishes and product selections are in the **Design** section of RyzeOS.", media: [{ type: "link" as const, url: "/design", caption: "Open the Ryze Design Tool" }] };
