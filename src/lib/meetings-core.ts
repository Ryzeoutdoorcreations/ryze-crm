/**
 * Video meetings: the rules and text handling with no database or server in them (tests/meetings.test.ts).
 * Safe to import from the browser.
 */

/** Subs and booth staff can be invited and join; they don't set meetings up. */
const JOIN_ONLY = ["installer", "pergola_installer", "event_staff"];
export const canHostMeetings = (roleKey: string | null | undefined) => !!roleKey && !JOIN_ONLY.includes(roleKey);

type Who = { id: string; roleKey: string };
type M = { hostId: string; status: string; shareRecording: boolean; recapSentAt: Date | null; invites: { userId: string }[] };
/** What this person may do with a meeting. The Owner and the host run it; everyone else needs an invite. */
export function meetingAccess(u: Who, m: M) {
  const manage = m.hostId === u.id || u.roleKey === "owner";
  const view = manage || m.invites.some((i) => i.userId === u.id);
  return { view, manage, transcript: manage || (view && m.shareRecording), recap: manage || (view && !!m.recapSentAt) };
}

/** Meetings this size and up start with mics off (less noise, and Daily bills transcripts per open mic). */
export const MUTE_AT = 5;

export type Line = { who: string; text: string };
const TIME = /^\s*(?:\d+:)?\d{1,2}:\d{2}[.,]\d{3}\s+-->/;
const unescapeVtt = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
/**
 * A WebVTT transcript as "who said what". Handles both ways a speaker is written: <v Jane Doe>Hi and <v>Jane Doe:</v>Hi.
 * Lines in a row from the same person are joined.
 */
export function parseVtt(vtt: string): Line[] {
  const out: Line[] = [];
  for (const block of vtt.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const rows = block.split("\n");
    const at = rows.findIndex((r) => TIME.test(r));
    if (at < 0) continue; // the WEBVTT header, notes and styles
    let who = "", text = rows.slice(at + 1).join(" ");
    const named = text.match(/^\s*<v(?:\.[^\s>]+)*\s+([^>]+)>/);
    const tagged = text.match(/^\s*<v>\s*([^<]{1,80}?)\s*:?\s*<\/v>/);
    if (named) { who = named[1]; text = text.slice(named[0].length); }
    else if (tagged) { who = tagged[1]; text = text.slice(tagged[0].length); }
    text = unescapeVtt(text.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
    who = unescapeVtt(who).trim() || "Someone";
    if (!text) continue;
    const last = out[out.length - 1];
    if (last && last.who === who) last.text += ` ${text}`; else out.push({ who, text });
  }
  return out;
}
export const linesToText = (lines: Line[]) => lines.map((l) => `${l.who}: ${l.text}`).join("\n");

/** One team's own plan, posted in its Messages channel. */
export type TeamPlan = { channelId: string; body: string; sent?: boolean };
export type Recap = { summary: string; topics: { title: string; points: string[] }[]; decisions: string[]; questions: string[]; plans: TeamPlan[] };
export type DraftAction = { title: string; detail: string | null; dueDay: string | null; assigneeIds: string[] };

const YMD = /^\d{4}-\d{2}-\d{2}$/;
export const realDay = (v: unknown): v is string => typeof v === "string" && YMD.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);

/**
 * Onyx's answer, checked: only real teammates and real channels survive, days have to exist, and lengths are capped.
 * Throws when it isn't a usable breakdown.
 */
export function readRecap(raw: string, known: { people: Set<string>; channels: Set<string> }): { recap: Recap; actions: DraftAction[] } {
  const a = raw.indexOf("{"), b = raw.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("no JSON in the answer");
  const j = JSON.parse(raw.slice(a, b + 1)) as Record<string, unknown>;
  const summary = str(j.summary, 2000);
  if (!summary) throw new Error("the answer has no summary");
  const objs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
  const seen = new Set<string>();
  return {
    recap: {
      summary,
      topics: objs(j.topics).map((t) => ({ title: str(t.title, 120), points: list(t.points, 10, 400) })).filter((t) => t.title).slice(0, 12),
      decisions: list(j.decisions, 20, 400), questions: list(j.questions, 20, 400),
      plans: objs(j.plans).map((p) => ({ channelId: str(p.channelId, 40), body: str(p.body, 3000) }))
        .filter((p) => p.body && known.channels.has(p.channelId) && !seen.has(p.channelId) && !!seen.add(p.channelId)).slice(0, 8),
    },
    actions: objs(j.actions).map((x) => ({ title: str(x.title, 200), detail: str(x.detail, 1000) || null, dueDay: realDay(x.due) ? x.due : null,
      assigneeIds: [...new Set(list(x.people, 10, 40))].filter((id) => known.people.has(id)) })).filter((x) => x.title).slice(0, 40),
  };
}

/** Has a live meeting been left? Five minutes empty, and not while people are still coming in at the start. */
export function emptyLongEnough(m: { startAt: Date; emptySince: Date | null }, now: Date) {
  return !!m.emptySince && now.getTime() - m.emptySince.getTime() >= 5 * 60_000 && now.getTime() >= m.startAt.getTime() + 15 * 60_000;
}
