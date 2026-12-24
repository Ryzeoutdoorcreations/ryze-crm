/**
 * Carter (sales recovery, internal name "Closer") ownership clock and contact rules: shared operating rules v1.0
 * (2026-12-19). Pure functions, no database; tests/carter.test.ts checks the engineering handoff's boundary cases.
 *
 * SHADOW MODE ONLY (David 2026-12-20): RyzeOS works out what *would* happen (who owns the deal, when it would transfer,
 * the rep's proposed commission share) and shows it to the Owner. Nothing here changes ownership, sends a text or call,
 * or touches payouts. Automated outbound customer contact stays off until David authorizes it specifically.
 */

const HOUR = 3_600_000;
/**
 * Sales-pipeline call taps and the no-sale MOD question started being recorded on 2026-12-20 (Arizona). Rep follow-up
 * before this can't be verified, so it shows as unknown, never as missed.
 */
export const TRACKING_START = new Date("2026-12-20T07:00:00Z");
export const REP_WINDOW_H = 72;
export const CALL_BY_H = 48;
export const RECOVERY_WINDOW_H = 24;
export const HIGH_VALUE = 20_000;
/** Transfer-relative checkpoints (days). A checkpoint is not an instruction to send. */
export const CADENCE_DAYS = [1, 3, 7, 14, 21, 30, 45, 60, 90] as const;

export type CycleState =
  | "sold" // a qualifying sale is recorded (existing RyzeOS rule: signed contract that still counts)
  | "closed" // explicit decline / stop / lost with a reason: no transfer, no nurture
  | "future" // paused as a Future Opportunity with a recontact date
  | "hold" // conflicting or missing timestamps: management reconciles, nothing automatic
  | "rep_exclusive" // inside the rep's 72 hours (or the 24-hour recovery window after a protected failure)
  | "protected" // signed with payment/financing pending at the cutoff: rep keeps it, Carter suspended
  | "would_transfer"; // past the cutoff and unresolved: Carter would own it (shadow)

export type CycleInput = {
  /** When the appointment was completed. null = unknown → hold. */
  completedAt: Date | null;
  value: number;
  soldAt?: Date | null;
  closedReason?: string | null;
  futureUntil?: Date | null;
  /** Signed but payment/financing still pending (not counted as a sale yet), and when it failed, if it did. */
  pending?: { since: Date; failedAt?: Date | null } | null;
  /** First rep call after completion, and the first rep text after that call. */
  repCallAt?: Date | null;
  repTextAfterCallAt?: Date | null;
  /** The call was answered (a talked outcome), so no text is needed. */
  callAnswered?: boolean;
  /** Manager override of the follow-up requirement (who, why, when are kept elsewhere). */
  followUpOverride?: boolean;
  /** The rep's latest call/text/note on the deal, and their next booked appointment or follow-up (David 2026-12-20:
   *  a deal the rep is still actively working after 72 hours stays with the rep). */
  repLastTouchAt?: Date | null;
  repNextAt?: Date | null;
};

export type Cycle = {
  state: CycleState;
  /** When the rep's exclusive window ends (72h after completion, or 24h after a protected failure). */
  cutoff: Date | null;
  callDue: Date | null;
  highValue: boolean;
  followUp: "compliant" | "missed" | "pending" | "unknown";
  reason: string;
};

const after = (d: Date, h: number) => new Date(d.getTime() + h * HOUR);

/** Rep follow-up rule: call by hour 48; if the call wasn't answered, a text afterwards. Or a manager override. */
export function followUpStatus(i: CycleInput, now: Date): Cycle["followUp"] {
  if (!i.completedAt) return "unknown";
  if (i.followUpOverride) return "compliant";
  if (i.completedAt < TRACKING_START && !(i.repCallAt && (i.callAnswered || i.repTextAfterCallAt))) return "unknown";
  const callDue = after(i.completedAt, CALL_BY_H);
  if (!i.repCallAt) return now < callDue ? "pending" : "missed";
  if (i.repCallAt > callDue) return "missed";
  if (i.callAnswered) return "compliant";
  if (i.repTextAfterCallAt && i.repTextAfterCallAt >= i.repCallAt) return "compliant";
  // Called on time, no answer, no text yet: still fixable until the rep's cutoff.
  return now < after(i.completedAt, REP_WINDOW_H) ? "pending" : "missed";
}

/** "Still actively working it": a rep call, text or note in the last 48 hours, or an appointment/follow-up booked ahead. */
export const REP_ACTIVE_H = 48;
export const repActive = (i: CycleInput, now: Date) =>
  (!!i.repLastTouchAt && i.repLastTouchAt.getTime() >= now.getTime() - REP_ACTIVE_H * HOUR) || (!!i.repNextAt && i.repNextAt > now);

export function evaluateCycle(i: CycleInput, now: Date): Cycle {
  const highValue = i.value >= HIGH_VALUE;
  const base = { highValue, callDue: i.completedAt ? after(i.completedAt, CALL_BY_H) : null, followUp: followUpStatus(i, now) };
  if (!i.completedAt) return { ...base, state: "hold", cutoff: null, reason: "No completed appointment time" };
  const repCutoff = after(i.completedAt, REP_WINDOW_H);
  // A verified sale wins, even one recorded at the same moment the transfer would run.
  if (i.soldAt) return { ...base, state: "sold", cutoff: repCutoff, reason: i.soldAt <= repCutoff ? "Sold by the rep inside 72 hours" : "Sold after the 72 hours" };
  if (i.closedReason) return { ...base, state: "closed", cutoff: repCutoff, reason: i.closedReason };
  if (i.futureUntil && i.futureUntil > now) return { ...base, state: "future", cutoff: repCutoff, reason: "Paused as a Future Opportunity" };
  if (i.pending && i.pending.since <= repCutoff) {
    if (!i.pending.failedAt) return { ...base, state: "protected", cutoff: null, reason: "Signed, payment or financing pending: rep keeps it, review every 48 h" };
    if (i.pending.failedAt > repCutoff) {
      const recovery = after(i.pending.failedAt, RECOVERY_WINDOW_H);
      if (now < recovery) return { ...base, state: "rep_exclusive", cutoff: recovery, reason: "24-hour recovery window after the payment/financing failed" };
      if (repActive(i, now)) return { ...base, state: "rep_exclusive", cutoff: recovery, reason: "Past the recovery window, but the rep is still actively working it" };
      return { ...base, state: "would_transfer", cutoff: recovery, reason: "Recovery window ended unsold" };
    }
  }
  if (now < repCutoff) return { ...base, state: "rep_exclusive", cutoff: repCutoff, reason: "Inside the rep's 72 hours" };
  if (repActive(i, now)) return { ...base, state: "rep_exclusive", cutoff: repCutoff, reason: "Past 72 hours, but the rep is still actively working it" };
  return { ...base, state: "would_transfer", cutoff: repCutoff, reason: "72 hours passed unsold" };
}

/**
 * Proposed rep share of their STANDARD commission when Carter closes a transferred deal (never a % of contract value).
 * 25% if the rep did the required follow-up, 0% if they missed it, review when the evidence is unknown. A proposal only:
 * payouts are not touched (compensation terms and payroll verification pending).
 */
export function repShareProposal(standardCommission: number, followUp: Cycle["followUp"], nurture = false) {
  if (nurture) return { share: 0, amount: 0, review: false };
  if (followUp === "compliant") return { share: 0.25, amount: Math.round(standardCommission * 25) / 100, review: false };
  if (followUp === "missed") return { share: 0, amount: 0, review: false };
  return { share: null, amount: null, review: true };
}

// ── Contact windows (customer-local; Arizona has no daylight saving) ────────────────────────────────────────────

/** One formatter per time zone: building one takes far longer than using it, and finding a contact time asks hundreds of times. */
const FORMATS = new Map<string, Intl.DateTimeFormat>();
/** Local wall-clock parts in a time zone. */
function parts(d: Date, tz: string) {
  const f = FORMATS.get(tz) ?? new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" });
  FORMATS.set(tz, f);
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, min: +p.minute, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
const nthWeekday = (y: number, m: number, wd: number, n: number) => { const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); return 1 + ((wd - first + 7) % 7) + (n - 1) * 7; };
const lastWeekday = (y: number, m: number, wd: number) => { const last = new Date(Date.UTC(y, m, 0)); return last.getUTCDate() - ((last.getUTCDay() - wd + 7) % 7); };

/** Federal holidays on their actual dates (open decision #6: which are "major" and whether observed dates count). */
export function federalHolidays(y: number): string[] {
  const k = (m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return [k(1, 1), k(1, nthWeekday(y, 1, 1, 3)), k(2, nthWeekday(y, 2, 1, 3)), k(5, lastWeekday(y, 5, 1)), k(6, 19), k(7, 4),
    k(9, nthWeekday(y, 9, 1, 1)), k(10, nthWeekday(y, 10, 1, 2)), k(11, 11), k(11, nthWeekday(y, 11, 4, 4)), k(12, 25)];
}

/** Outbound sales calls/texts: weekdays 9 AM–7 PM, weekends 10 AM–4 PM, customer-local, no federal holidays. End is exclusive. */
export function inContactWindow(at: Date, tz = "America/Phoenix") {
  const p = parts(at, tz);
  const day = `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  if (federalHolidays(p.y).includes(day)) return false;
  const mins = p.h * 60 + p.min;
  const weekend = p.wd === 0 || p.wd === 6;
  return weekend ? mins >= 600 && mins < 960 : mins >= 540 && mins < 1140;
}

/** The first permitted moment at or after `at` (checked in 15-minute steps, at most 10 days ahead). Unknown time zone → null (hold). */
export function nextContactTime(at: Date, tz: string | null = "America/Phoenix"): Date | null {
  if (!tz) return null;
  if (inContactWindow(at, tz)) return at;
  let t = new Date(Math.ceil(at.getTime() / (15 * 60_000)) * 15 * 60_000);
  for (let i = 0; i < 10 * 96; i++, t = new Date(t.getTime() + 15 * 60_000)) if (inContactWindow(t, tz)) return t;
  return null;
}

/** Internal routine alert hours (Arizona): David + Super Admin 6 AM–9 PM, reps 7 AM–8 PM. Outside → queue. */
export function internalAlertOk(at: Date, who: "management" | "rep") {
  const p = parts(at, "America/Phoenix");
  const mins = p.h * 60 + p.min;
  return who === "management" ? mins >= 360 && mins < 1260 : mins >= 420 && mins < 1200;
}

// ── Budget (Carter $250/month cap, alerts at $125 / $187.50 / $225) ─────────────────────────────────────────────

export const CARTER_CAP = 250;
export const CARTER_ALERTS = [125, 187.5, 225] as const;

/**
 * Admit paid work one reservation at a time: settled + in-flight reservations + this request must stay within the cap.
 * Amounts in cents to avoid float drift. Returns which of the requests were admitted, in order.
 */
export function admitReservations(settledCents: number, inFlightCents: number[], requestsCents: number[], capCents = CARTER_CAP * 100) {
  let used = settledCents + inFlightCents.reduce((a, b) => a + b, 0);
  return requestsCents.map((r) => { if (r > 0 && used + r <= capCents) { used += r; return true; } return false; });
}
/** Thresholds crossed going from `before` to `after` (dollars), each notified once per budget period. */
export const alertsCrossed = (before: number, after: number) => [...CARTER_ALERTS, CARTER_CAP].filter((t) => before < t && after >= t);
