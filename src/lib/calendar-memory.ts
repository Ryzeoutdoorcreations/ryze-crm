/**
 * Calendar remembers the last reps / view / filters each person picked (David 2026-12-10:
 * "go to home and back and it resets to the whole team"). Kept in a cookie on the device, one per user,
 * so it survives leaving the page and closing the app, and works on phone, iPad and the iOS app alike.
 */
export const CAL_KEYS = ["view", "reps", "show", "tasks"] as const;
export type CalMemory = Partial<Record<(typeof CAL_KEYS)[number], string>>;

export const calCookieName = (userId: string) => `ryze_cal_${userId.replace(/[^A-Za-z0-9_-]/g, "")}`;

export function readCalMemory(raw: string | undefined): CalMemory {
  if (!raw) return {};
  try {
    const o = JSON.parse(decodeURIComponent(raw));
    const out: CalMemory = {};
    for (const k of CAL_KEYS) if (typeof o?.[k] === "string" && o[k] && o[k].length < 2000) out[k] = o[k];
    return out;
  } catch { return {}; }
}
