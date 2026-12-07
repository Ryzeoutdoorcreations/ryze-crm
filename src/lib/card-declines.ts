/**
 * What a card decline means and what to do about it (Tricera rep, 2026-12-07: "pass through the processor's code and reason,
 * not just declined", with a plain-English what-to-do, and alert the rep/office on the serious ones like lost/stolen pick up).
 *
 * The gateway sends status ("Declined"/"Error"), error_code and error_message (the processor's own reason, e.g. "Do Not Honor",
 * "Pick Up Card"), sometimes error_details, plus AVS/CVV results. Codes vary by processor, so each entry matches the classic
 * card network response code (05, 41, 51…) when that's what error_code holds, or words in the message.
 * Pure (no database), so the pay page, invoice page and alerts all read it the same way.
 */

export type DeclineInput = { status?: string | null; statusCode?: string | null; code?: string | null; message?: string | null; details?: string | null; avs?: string | null; cvv?: string | null };

export type DeclineHelp = {
  kind: string;
  /** Short name for the office, e.g. "Lost or stolen card" */
  title: string;
  /** What it means, for the office/rep */
  meaning: string;
  /** What the rep/office should do next */
  todo: string;
  /** What the customer sees on the pay page (never says fraud/stolen) */
  customer: string;
  /** Lost/stolen/pick up/fraud: alert the rep and office, and don't keep retrying the card */
  serious: boolean;
};

type Rule = DeclineHelp & { codes: string[]; words?: RegExp };

const CALL_BANK = "Please call the number on the back of your card, or use a different card.";

const RULES: Rule[] = [
  { kind: "pickup", codes: ["04", "07", "41", "43"], words: /pick ?up|lost|stolen|capture card/i, serious: true,
    title: "Lost or stolen card (pick up)",
    meaning: "The bank says this card was reported lost or stolen and should be taken out of use.",
    todo: "Don't run this card again. Ask the customer for a different card and, if anything feels off, check with the office before doing more work. Remove it from card on file.",
    customer: `Your bank declined this card. ${CALL_BANK}` },
  { kind: "fraud", codes: ["34", "59", "63", "F1", "F2"], words: /fraud|security violation|suspect/i, serious: true,
    title: "Suspected fraud",
    meaning: "The bank's fraud check stopped this charge.",
    todo: "Don't retry. Have the customer call their bank to confirm the charge is theirs, then try once more, or take a different card. Let the office know.",
    customer: `Your bank stopped this charge to protect your account. ${CALL_BANK}` },
  { kind: "revoked", codes: ["R0", "R1", "R3"], words: /stop payment|revoc|revoked|cancel(l)?ed authorization/i, serious: true,
    title: "Customer stopped payments on this card",
    meaning: "The cardholder told their bank to stop charges from us (or all recurring charges).",
    todo: "Don't charge this card again. Call the customer and get a new card or another way to pay.",
    customer: `Your bank declined this card. ${CALL_BANK}` },
  { kind: "do_not_honor", codes: ["05"], words: /do not honou?r|not honou?red/i, serious: false,
    title: "Do not honor",
    meaning: "The bank declined it without saying why. Often a fraud hold, a daily limit, or a card not set up for large charges.",
    todo: "Ask the customer to call their bank (number on the back of the card) to approve the charge, then try again. Or use a different card.",
    customer: `Your bank declined this card. ${CALL_BANK}` },
  { kind: "funds", codes: ["51", "61", "65", "N4"], words: /insufficient|nsf|not sufficient|exceeds?.*(limit|amount)|over limit|credit limit|withdrawal/i, serious: false,
    title: "Not enough funds or over the limit",
    meaning: "The card doesn't have enough available credit or money, or the amount is over the card's limit.",
    todo: "Ask for a different card, or split the payment across two cards (charge part, then the rest on another card).",
    customer: "This card doesn't have enough available for this payment. Please use a different card, or call our office to split the payment." },
  { kind: "expired", codes: ["54", "33"], words: /expired|expir/i, serious: false,
    title: "Card expired",
    meaning: "The card has expired, or the expiration date entered doesn't match.",
    todo: "Check the expiration date with the customer, or get their new card. Update card on file.",
    customer: "This card is expired or the expiration date doesn't match. Please check it or use a different card." },
  { kind: "cvv", codes: ["N7", "82", "CV"], words: /cvv|cvc|cid|security code/i, serious: false,
    title: "Security code (CVV) didn't match",
    meaning: "The 3 or 4 digit code on the card was wrong.",
    todo: "Have the customer re-enter the card carefully. If it fails again, use a different card.",
    customer: "The security code (CVV) didn't match. Please check it and try again." },
  { kind: "avs", codes: [], words: /avs|address|zip|postal/i, serious: false,
    title: "Billing ZIP or address didn't match",
    meaning: "The ZIP code entered doesn't match the bank's billing address, so the fraud filter blocked it.",
    todo: "Ask the customer for the ZIP code their card statement goes to and try again.",
    customer: "The billing ZIP code didn't match your card. Please enter the ZIP code your card statement goes to." },
  { kind: "card_number", codes: ["14", "15", "56", "78"], words: /invalid (card|account)|card number|no such (issuer|card)|bad card|no card record|blocked, first used/i, serious: false,
    title: "Card number not valid",
    meaning: "The bank doesn't recognize this card number, or the card hasn't been activated.",
    todo: "Re-enter the card carefully. If it's a new card, the customer may need to activate it first.",
    customer: "That card number didn't work. Please check it, or use a different card." },
  { kind: "not_allowed", codes: ["57", "58", "62", "93"], words: /not permitted|not allowed|restricted|transaction not (permitted|allowed)/i, serious: false,
    title: "Card can't be used for this",
    meaning: "The bank doesn't allow this card for this kind of charge (some debit, prepaid, HSA or business cards are restricted).",
    todo: "Use a different card.",
    customer: `This card can't be used for this payment. ${CALL_BANK}` },
  { kind: "call_bank", codes: ["01", "02"], words: /refer|call (issuer|bank|center)|voice/i, serious: false,
    title: "Call the bank",
    meaning: "The bank wants the cardholder to call them before approving this.",
    todo: "Ask the customer to call the number on the back of their card, then try again.",
    customer: `Your bank needs you to call them before this payment can go through. ${CALL_BANK}` },
  { kind: "duplicate", codes: ["94"], words: /duplicate/i, serious: false,
    title: "Looks like a duplicate charge",
    meaning: "The same amount was just charged to this card, so the gateway stopped a possible double charge.",
    todo: "Check Payments on this invoice before trying again: the first one probably went through.",
    customer: "This looks like a payment you just made. Please check your email for a receipt before trying again, or call our office." },
  { kind: "try_later", codes: ["91", "96", "19", "68", "06", "28", "92"], words: /unavailable|timeout|timed out|try again|system (error|malfunction)|re-?enter|issuer (inoperative|down)/i, serious: false,
    title: "Bank or network problem",
    meaning: "The bank or card network didn't answer in time. Nothing was charged.",
    todo: "Wait a minute and try again. If it keeps happening, call Tricera support.",
    customer: "Your bank didn't answer in time. Nothing was charged. Please try again in a minute." },
  { kind: "setup", codes: ["03", "12", "13", "30", "40"], words: /invalid (merchant|transaction|amount)|format error|merchant/i, serious: false,
    title: "Gateway or setup problem",
    meaning: "The charge was set up in a way the processor didn't accept (not the customer's fault).",
    todo: "Don't keep retrying. Send the code and reason to the office so they can check with Tricera support.",
    customer: "We couldn't process this payment on our side. Nothing was charged. Please call our office at (480) 431-6497." },
];

const DEFAULT: DeclineHelp = { kind: "other", serious: false, title: "Declined",
  meaning: "The bank or gateway declined the charge. See the code and reason for details.",
  todo: "Ask the customer to call their bank or use a different card. If the reason doesn't make sense, send it to the office.",
  customer: `The payment was declined. ${CALL_BANK}` };

/** Picks the explanation for a decline from the processor's code and reason. */
export function explainDecline(d: DeclineInput): DeclineHelp {
  const code = (d.code ?? "").trim().toUpperCase();
  const text = [d.message, d.details].filter(Boolean).join(" ");
  // Serious ones win if either the code or the words say so.
  for (const r of RULES) if (r.serious && (r.codes.includes(code) || (r.words && r.words.test(text)))) return strip(r);
  for (const r of RULES) if (r.codes.includes(code)) return strip(r);
  for (const r of RULES) if (r.words && r.words.test(text)) return strip(r);
  if (d.cvv && /^N$/i.test(d.cvv)) return strip(RULES.find((r) => r.kind === "cvv")!);
  if (/blocked/i.test(d.status ?? "")) return strip(RULES.find((r) => r.kind === "avs")!);
  return DEFAULT;
}

const strip = ({ codes: _c, words: _w, ...h }: Rule): DeclineHelp => h; // eslint-disable-line @typescript-eslint/no-unused-vars

/** "05 · Do Not Honor" style label of what the processor actually sent. */
export function rawDecline(d: DeclineInput) {
  const parts = [d.code, d.message].map((x) => (x ?? "").trim()).filter(Boolean);
  if (d.details && d.details.trim() && !parts.includes(d.details.trim())) parts.push(d.details.trim());
  if (!parts.length && d.status) parts.push(d.status);
  return [...new Set(parts)].join(" · ") || "no reason given";
}

/** For Settings/help: every explanation, in order. */
export const DECLINE_GUIDE = RULES.map(({ codes, ...h }) => ({ ...strip({ codes, ...h } as Rule), codes }));
