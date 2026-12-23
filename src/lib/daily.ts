/**
 * Daily.co: the video service behind Video meetings (rooms, recording, transcripts). David 2026-12-23: replaces Zoom for
 * internal meetings. Rooms are private: nobody gets in without a pass RyzeOS makes for someone invited.
 * Netlify: DAILY_API_KEY. Docs: https://docs.daily.co/reference/rest-api
 */
import "server-only";
import { integrationOn } from "./integration-switch";

const base = () => (process.env.DAILY_API_BASE?.trim() || "https://api.daily.co/v1").replace(/\/$/, "");
const key = () => process.env.DAILY_API_KEY?.trim() ?? "";
export const dailyKeySet = () => !!key();
export const dailyReady = async () => dailyKeySet() && (await integrationOn("daily"));

export class DailyError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(path: string, init: { method?: string; body?: object } = {}): Promise<T> {
  const res = await fetch(`${base()}${path}`, { method: init.method ?? "GET", cache: "no-store", signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${key()}`, ...(init.body ? { "Content-Type": "application/json" } : {}) }, body: init.body ? JSON.stringify(init.body) : undefined });
  const j = (await res.json().catch(() => ({}))) as { error?: string; info?: string };
  if (!res.ok) throw new DailyError(res.status, [j.error, j.info].filter((x) => typeof x === "string").join(": ") || `Daily answered ${res.status}`);
  return j as T;
}

/** For Settings › Integrations. ok null = no key yet. */
export async function dailyStatus(): Promise<{ ok: boolean | null; error?: string }> {
  if (!dailyKeySet()) return { ok: null };
  try { await call("/rooms?limit=1"); return { ok: true }; }
  catch (e) { return { ok: false, error: e instanceof DailyError && e.status === 401 ? "Daily doesn't recognize this API key. Copy it again from Daily › Developers." : `Daily: ${(e as Error).message}` }; }
}

export type Room = { name: string; url: string };
/** The meeting's private room, made the first time someone joins. */
export async function ensureRoom(name: string): Promise<Room> {
  try {
    return await call<Room>("/rooms", { method: "POST", body: { name, privacy: "private",
      properties: { enable_recording: "cloud", enable_transcription_storage: true, enable_screenshare: true } } });
  } catch (e) {
    // Two people joining at the same moment: the second finds the room already made.
    if (e instanceof DailyError && e.status === 400 && /already exists/i.test(e.message)) return call<Room>(`/rooms/${name}`);
    throw e;
  }
}

/** A pass into one room for one person. */
export async function meetingToken(p: { room: string; userId: string; name: string; manager: boolean; hours: number }) {
  const r = await call<{ token: string }>("/meeting-tokens", { method: "POST", body: { properties: {
    room_name: p.room, user_id: p.userId, user_name: p.name, is_owner: p.manager, exp: Math.floor(Date.now() / 1000) + p.hours * 3600 } } });
  return r.token;
}

const alreadyOn = (e: unknown) => e instanceof DailyError && e.status === 400 && /already|active|in progress/i.test(e.message);
/** Starts recording and the transcript. Safe to call again: Daily refuses a second one and that refusal is ignored. */
export async function startCapture(room: string) {
  const go = (what: string) => call(`/rooms/${room}/${what}/start`, { method: "POST", body: {} }).then(() => null, (e) => (alreadyOn(e) ? null : `${what}: ${(e as Error).message}`));
  const errors = (await Promise.all([go("recordings"), go("transcription")])).filter((x): x is string => !!x);
  return { ok: !errors.length, errors };
}

/** Closes the room for everyone: stops recording and sends out anyone still in it. Best effort. */
export async function closeRoom(room: string) {
  await Promise.allSettled([call(`/rooms/${room}/recordings/stop`, { method: "POST", body: {} }), call(`/rooms/${room}/transcription/stop`, { method: "POST", body: {} })]);
  const { data } = await call<{ data?: { id: string }[] }>(`/rooms/${room}/presence`).catch(() => ({ data: [] }));
  if (data?.length) await call(`/rooms/${room}/eject`, { method: "POST", body: { ids: data.map((p) => p.id) } }).catch((e) => console.error("daily eject", e));
}

/** How many people are in the room right now. */
export async function peopleIn(room: string) {
  return (await call<{ total_count: number }>(`/rooms/${room}/presence`)).total_count;
}

export type DailyRecording = { id: string; start_ts: number; status: string; duration?: number };
export const roomRecordings = async (room: string) => (await call<{ data?: DailyRecording[] }>(`/recordings?room_name=${encodeURIComponent(room)}&limit=50`)).data ?? [];
export const recordingLink = async (id: string) => (await call<{ download_link: string }>(`/recordings/${encodeURIComponent(id)}/access-link?valid_for_secs=14400`)).download_link;
export const deleteRecording = (id: string) => call(`/recordings/${encodeURIComponent(id)}`, { method: "DELETE" });

export type DailyTranscript = { transcriptId: string; status: string; isVttAvailable?: boolean; created_at?: string };
export const roomTranscripts = async (room: string) => (await call<{ data?: DailyTranscript[] }>(`/transcript?room_name=${encodeURIComponent(room)}&limit=50`)).data ?? [];
export const deleteTranscript = (id: string) => call(`/transcript/${encodeURIComponent(id)}`, { method: "DELETE" });
export async function transcriptText(id: string) {
  const r = await call<{ link?: string; download_link?: string }>(`/transcript/${encodeURIComponent(id)}/access-link`);
  const url = r.link ?? r.download_link;
  if (!url) throw new DailyError(500, "Daily sent no transcript link");
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new DailyError(res.status, `Transcript download failed (${res.status})`);
  return res.text();
}
