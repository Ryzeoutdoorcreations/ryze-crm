import "server-only";
/**
 * Carter's training (David 2026-12-27: "a training section for carter on how to handle questions and objections"). Each
 * card is something customers say and how he handles it, edited by the Owner in Command Center > Carter > Training. The
 * starting set comes from Ryze Academy (Advanced Objection Handling, rehash lessons). Kept in one setting, so a card that's
 * changed or deleted stays that way. Product questions are looked up in Onyx's knowledge base.
 */
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { customerFacts } from "../onyx-knowledge";

export type TrainingCard = { id: string; when: string; how: string };
const KEY = "carter.training";
export const CARD_LIMITS = { when: 200, how: 700, cards: 60 };

export const STARTING_CARDS: TrainingCard[] = [
  { id: "price", when: "It's too expensive / over our budget", how: "Agree it's a real investment, then find out which it is: over the budget they planned, or not sure what they get for it? If it's budget, bring up doing the project in phases, simpler materials, or monthly payments through GoodLeap. If it's value, talk about what's included under the surface: the base, compaction and edging." },
  { id: "think", when: "We need to think about it", how: "Say that makes sense, then ask what they want to think through: the design, the investment or the timing. Answer that one thing, then offer to have a manager come back out and go through it with them." },
  { id: "cheaper", when: "Another company is cheaper", how: "Offer to compare the two line by line. Ask if they'd text a picture of the other quote. Good things to compare: base depth and compaction, edging, infill, materials, demolition and haul-off, warranty, ROC license. Never knock the other company, and don't promise to match it." },
  { id: "estimates", when: "We're getting more quotes", how: "Encourage it. Offer a short list of what to ask every company so they compare the same thing: base depth, edging, infill, demolition, warranty, license. Ask what they hope to learn from the other quotes." },
  { id: "spouse", when: "I have to talk to my spouse", how: "Say of course. Offer to have a manager come back out when both of them are home, and ask what their spouse will care about most." },
  { id: "bestprice", when: "What's your best price? Can you do better?", how: "First ask: if we can make the investment work, is everything else about the project right for you? If yes, offer a visit from a manager, who can go over the numbers with them. Never offer a number yourself." },
  { id: "monthly", when: "We can't pay that much up front", how: "Ask whether it's the up-front amount, the monthly amount or the total. Bring up monthly payments through GoodLeap and doing the project in phases. Never promise they'll be approved, or give a rate or payment." },
  { id: "wait", when: "Not right now / maybe next year", how: "Ask what's behind the timing. If it's money, bring up phases or monthly payments. If it's the season or an event, ask what date they'd want it finished by and work back from there. If they give a real date to check back, respect it." },
  { id: "trust", when: "How do I know you'll do good work? / warranty", how: "Ryze started as a wholesale turf supplier and began installing after hearing homeowners' stories about poor work and contractors who disappeared. Give the ROC license, #343847, which they can look up. Offer to have someone go over exactly what the warranty covers." },
  { id: "same", when: "They all look the same when they're done", how: "Agree they can look alike on day one. The difference is underneath: base, compaction, how the edges are secured. Ask if they'd like to see what's included under theirs." },
  { id: "hoa", when: "We're waiting on the HOA", how: "Ask where they are with it. Offer to have someone at Ryze help with the drawings or details the HOA wants, so the project is ready to go once it's approved." },
  { id: "change", when: "We want to change the design", how: "Great sign. Ask what they'd change and what matters most to them. Offer to have a manager or senior rep come back out and redo the design with them on the spot." },
  { id: "why", when: "They won't say why they didn't sign", how: "Make it easy to answer: was it more the price, the design, the timing, or how the visit went? Say honest feedback helps us get it right." },
  { id: "rep", when: "We didn't like the rep / the visit didn't go well", how: "Thank them for telling us and say we'd like to make it right. Ask what they wished had gone differently. Offer a different person, a manager or senior rep, to come out and start fresh. Never blame the rep." },
  { id: "again", when: "Why should someone come out again?", how: "Tie it to what they told you: a manager can adjust the design, go over options for the budget and answer everything in one visit, and there's no obligation. Then ask which day works better." },
  { id: "quiet", when: "They stopped answering", how: "Never just ask if they decided. Give them something useful each time: an idea for their yard, a way to phase it, a question about the one thing that held them up. Keep it short and easy to answer." },
];

const clean = (c: { id?: unknown; when?: unknown; how?: unknown }): TrainingCard => ({ id: String(c.id ?? ""), when: String(c.when ?? "").trim().slice(0, CARD_LIMITS.when), how: String(c.how ?? "").trim().slice(0, CARD_LIMITS.how) });

export async function trainingCards(): Promise<TrainingCard[]> {
  const row = await db.setting.findUnique({ where: { key: KEY } });
  return Array.isArray(row?.value) ? (row.value as object[]).map(clean) : STARTING_CARDS;
}

const store = (cards: TrainingCard[], userId: string) => db.setting.upsert({ where: { key: KEY }, update: { value: cards, updatedById: userId }, create: { key: KEY, value: cards, updatedById: userId } });

/** Adds a card (no id) or changes one. */
export async function saveCard(input: { id: string; when: string; how: string }, userId: string) {
  const card = clean(input);
  if (!card.when || !card.how) throw new Error("Fill in both boxes.");
  const cards = await trainingCards();
  if (!card.id) {
    if (cards.length >= CARD_LIMITS.cards) throw new Error(`Carter can hold ${CARD_LIMITS.cards} cards. Delete one first.`);
    await store([...cards, { ...card, id: randomUUID() }], userId);
  } else {
    if (!cards.some((c) => c.id === card.id)) throw new Error("That card was deleted.");
    await store(cards.map((c) => (c.id === card.id ? card : c)), userId);
  }
}
export const deleteCard = async (id: string, userId: string) => store((await trainingCards()).filter((c) => c.id !== id), userId);

/** What he reads before writing: every card, plus product facts that fit what the customer just asked. */
export async function trainingText(asked: string | null) {
  const [cards, facts] = await Promise.all([trainingCards(), asked ? customerFacts(asked) : []]);
  return [
    "How Ryze wants questions and objections handled (put it in your own words, one point at a time):",
    ...cards.map((c) => `- "${c.when}": ${c.how}`),
    ...(facts.length ? ["", "Product facts you may use:", ...facts.map((f) => `- ${f.question} ${f.answer}`)] : []),
  ].join("\n");
}
