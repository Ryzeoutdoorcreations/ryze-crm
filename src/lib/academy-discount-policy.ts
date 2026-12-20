/**
 * Discount ladder (David 2026-12-20, Apex/Carter governance v1.0, chosen over the earlier Academy 7% rule):
 * rep up to 10% inclusive, MOD above 10% through 15%, David or a Super Admin above 15%. Older 7% training language is
 * superseded. These rewrite rules turn the old policy sentences into the new ones. They are applied once to the
 * Academy content already in the database (academy-seed.ts patchDiscountLadder) and were applied to the curriculum
 * source files, so a fresh seed says the same thing.
 *
 * Only policy sentences change. Worked examples and customer lines that merely mention 7% (a scenario where the rep
 * already applied 7%, a table row showing 7% of $30,000) stay as they are.
 */

const OWNER = "David or a Super Admin";

export const LADDER_RULES: [RegExp, string | ((m: string, a: string) => string)][] = [
  // Rep authority 7% → 10%
  [/Rep authority is 7%/g, "Rep authority is 10%"],
  [/Rep cap remains 7%/g, "Rep cap remains 10%"],
  [/(up to |above |exceeding |exceed |maximum total discount of |RYZE STANDARD: |Follow |\| Sales Representative \| )7%/g, (_m, a) => `${a}10%`],
  [/(^|["\s])7% representative authority/g, (_m, a) => `${a}10% representative authority`],
  [/(up to |above )\*\*7%\*\*/g, (_m, a) => `${a}**10%**`],
  [/On \$30,000, the rep limit is \$2,100 off, leaving \$27,900\./g, "On $30,000, the rep limit is $3,000 off, leaving $27,000."],
  // 15% stays the MOD maximum; above it now goes to David or a Super Admin (not "never").
  [/rep up to 10%, MOD above 10%, maximum 15%/g, `rep up to 10%, MOD above 10% through 15%, above 15% ${OWNER}`],
  [/never above 15%/g, `above 15% only with ${OWNER}`],
  [/nothing above 15%/g, `above 15% only with ${OWNER}`],
  [/No discounts above 15%/g, `Discounts above 15% need ${OWNER}`],
  [/Anything above 15% is not permitted/g, `Anything above 15% needs ${OWNER}`],
  [/The total discount cannot exceed 15%(?! without)/g, `The total discount cannot exceed 15% without ${OWNER}`],
  [/with an absolute maximum total discount of 15%/g, `with a MOD maximum total discount of 15% (above that needs ${OWNER})`],
  [/with a maximum total discount of 15%/g, `with a MOD maximum total discount of 15% (above that needs ${OWNER})`],
  [/The maximum total discount permitted is 15%/g, `The MOD can approve up to 15% total; above that needs ${OWNER}`],
  [/The maximum total discount is \*\*15%\*\*/g, `The MOD maximum total discount is **15%**; above that needs ${OWNER}`],
  [/Maximum total is 15%, so minimum for unchanged scope is \$25,500/g, "The MOD maximum is 15%, so the lowest a MOD can approve for unchanged scope is $25,500"],
  [/the absolute maximum is \$4,500 off/g, "the MOD maximum is $4,500 off"],
  [/What is the maximum total discount\?/g, "What is the most a MOD can approve?"],
];

export function rewriteText(s: string): string {
  let out = s;
  for (const [re, to] of LADDER_RULES) out = typeof to === "string" ? out.replace(re, to) : out.replace(re, to as (m: string, a: string) => string);
  return out;
}

const REP_CAP_Q = /rep(resentative)?('s)? (independent )?discount (cap|authority)/i;

/** Quiz questions about the rep's own cap: the "7%" and "10%" choices swap, so 10% is now the right answer. */
function fixQuestion(q: Record<string, unknown>) {
  const choices = q.choices;
  if (typeof q.q !== "string" || !REP_CAP_Q.test(q.q) || !Array.isArray(choices)) return;
  const i7 = choices.indexOf("7%"), i10 = choices.indexOf("10%");
  if (i7 < 0 || q.answer !== i7) return;
  if (i10 >= 0) { choices[i10] = "7%"; choices[i7] = "10%"; } else choices[i7] = "10%";
}

/** Rewrites every string inside a JSON value (lesson steps, quizzes, exams, requirements). Returns a new value. */
export function rewritePolicy<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return rewriteText(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const o = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, walk(x)]));
      if ("q" in o && "choices" in o) fixQuestion(o);
      return o;
    }
    return v;
  };
  return walk(value) as T;
}

export const mentionsOldPolicy = (v: unknown) => /\b7%|15%/.test(typeof v === "string" ? v : JSON.stringify(v ?? ""));
