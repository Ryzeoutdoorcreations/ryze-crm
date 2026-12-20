/**
 * Pure helpers for Siro (no database, no network) so they can be unit tested (tests/siro-match.test.ts).
 *  - siroRecordUrl: the "Start recording in Siro" link in Siro's documented deep-link format
 *    (https://docs.siro.ai/triggering-recordings/deep-links).
 *  - matchRecording: which RyzeOS appointment an unlinked Siro recording belongs to. David 2026-12-20: only link when the
 *    match is unambiguous; anything else stays unlinked for someone to link by hand in Siro.
 */

/** A recording may start up to an hour before the booked time (rep early) and up to an hour after it ends (ran long). */
export const MATCH_BEFORE_MS = 60 * 60_000;
export const MATCH_AFTER_MS = 60 * 60_000;

export type MatchAppointment = { id: string; startAt: Date; endAt: Date; status: string; assignedToId: string | null; shadowIds?: string[] };
export type MatchResult =
  | { ok: true; appointmentId: string }
  | { ok: false; reason: "no_time" | "rep_unknown" | "no_match" | "ambiguous"; candidates: number };

/**
 * Links only when the rep who recorded is known AND exactly one of that rep's live appointments (assigned or riding along)
 * covers the recording's start time. Cancelled appointments never count. No rep, no appointment or more than one → no link.
 */
export function matchRecording(input: { recordedAt: Date | null; repId: string | null; appointments: MatchAppointment[] }): MatchResult {
  const { recordedAt, repId, appointments } = input;
  if (!recordedAt || Number.isNaN(recordedAt.getTime())) return { ok: false, reason: "no_time", candidates: 0 };
  const t = recordedAt.getTime();
  const inWindow = appointments.filter((a) => a.status !== "cancelled"
    && t >= a.startAt.getTime() - MATCH_BEFORE_MS && t <= a.endAt.getTime() + MATCH_AFTER_MS);
  if (!repId) return { ok: false, reason: "rep_unknown", candidates: inWindow.length };
  const mine = inWindow.filter((a) => a.assignedToId === repId || (a.shadowIds ?? []).includes(repId));
  if (mine.length === 1) return { ok: true, appointmentId: mine[0].id };
  return { ok: false, reason: mine.length ? "ambiguous" : "no_match", candidates: mine.length };
}

export const MATCH_REASON: Record<Exclude<MatchResult, { ok: true }>["reason"], string> = {
  no_time: "Siro didn't say when it was recorded",
  rep_unknown: "RyzeOS doesn't know which rep this Siro user is yet",
  no_match: "no appointment for that rep around that time",
  ambiguous: "more than one appointment for that rep around that time",
};

/**
 * Siro's documented deep link. With the integration connection ID, the recording is tied to the RyzeOS appointment
 * (Engagement, whose CRM id is the appointment id we sync to Siro). Without it, it still opens Siro and starts recording.
 */
export function siroRecordUrl(a: { id: string; title?: string | null }, integrationConnectionId: string) {
  const p = new URLSearchParams({ action: "start" });
  if (a.title) p.set("title", a.title);
  const conn = integrationConnectionId.trim();
  if (conn) {
    p.set("integrationConnectionId", conn);
    p.set("crmObjects", JSON.stringify([{ objectType: "Engagement", objectId: a.id }]));
  }
  return `https://app.siro.ai/record?${p}`;
}

/** Siro user → RyzeOS user, learned from recordings Siro linked itself. Stored as JSON in Setting "siro.userMap". */
export function parseUserMap(raw: string | null | undefined): Record<string, string> {
  try { const v = JSON.parse(raw || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, string> : {}; } catch { return {}; }
}
