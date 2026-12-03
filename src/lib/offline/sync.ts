"use client";
/**
 * Sends what's waiting in the outbox, oldest first, whenever the phone has signal again
 * (on opening the app, when the phone says it's back online, and every 30 seconds while anything waits).
 */
import { enqueue, isNetworkError, listOutbox, looksOffline, newId, removeOutbox, unpackFile, updateOutbox, type OutboxItem, type OutboxKind } from "@/lib/offline/outbox";
import { sendPhotoOrKeep, sendVideoOrKeep, type PhotoTarget, type Spot } from "@/components/job-photo-upload";

export type SendOutcome = { status: "sent"; data?: Record<string, unknown> } | { status: "queued" } | { status: "error"; error: string };
type Answer = { ok: boolean; offline?: boolean; signIn?: boolean; error?: string; data?: Record<string, unknown> };

/** One save to /api/offline/sync. */
async function post(id: string, kind: OutboxKind, payload: Record<string, unknown>, at: number): Promise<Answer> {
  if (looksOffline()) return { ok: false, offline: true };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20_000);
  try {
    const r = await fetch("/api/offline/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, kind, payload, at }), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, data: j };
    if (r.status === 401) return { ok: false, signIn: true, error: j.error ?? "Sign in again to upload." };
    if (r.status >= 502) return { ok: false, offline: true };
    return { ok: false, error: j.error ?? "The server didn't take it." };
  } catch (e) {
    return isNetworkError(e) || (e as Error)?.name === "AbortError" ? { ok: false, offline: true } : { ok: false, error: (e as Error).message };
  } finally { clearTimeout(t); }
}

/**
 * Save now if there's signal, otherwise keep it on the phone. status "queued" means it's waiting to upload.
 * `key`: a later save of the same thing replaces the waiting one.
 */
export async function saveOrQueue(kind: OutboxKind, payload: Record<string, unknown>, label: string, key?: string): Promise<SendOutcome> {
  const id = newId(), at = Date.now();
  const r = await post(id, kind, payload, at);
  if (r.ok) return { status: "sent", data: r.data };
  if (r.offline) {
    try { await enqueue({ id, kind, payload, label, key, createdAt: at }); return { status: "queued" }; }
    catch { return { status: "error", error: "No signal, and this phone couldn't hold the save. Try again when you have signal." }; }
  }
  return { status: "error", error: r.error ?? "Didn't save." };
}

async function sendOne(item: OutboxItem): Promise<Answer> {
  if (item.kind === "media") {
    const p = item.payload as { target: PhotoTarget; spot: Spot; takenAt: number; video?: boolean };
    const f = item.files?.[0];
    if (!f) return { ok: true }; // nothing to send
    const file = unpackFile(f);
    const r = p.video ? await sendVideoOrKeep(file, p.target, p.spot, undefined, p.takenAt, { queue: false }) : await sendPhotoOrKeep(file, p.target, p.spot, p.takenAt, { queue: false });
    if (!r.error) return { ok: true };
    if (r.status === 401) return { ok: false, signIn: true, error: r.error };
    return r.offline ? { ok: false, offline: true } : { ok: false, error: r.error };
  }
  return post(item.id, item.kind, item.payload, item.createdAt);
}

let running: Promise<FlushResult> | null = null;
export type FlushResult = { sent: number; left: number; failed: number; signIn?: boolean };

/** Send everything waiting (one at a time). Stops at the first signal problem. */
export function flushOutbox(): Promise<FlushResult> {
  if (running) return running;
  running = (async () => {
    let sent = 0, signIn = false;
    try {
      for (const item of await listOutbox()) {
        if (item.failed) continue;
        if (looksOffline()) break;
        const r = await sendOne(item);
        if (r.ok) { await removeOutbox(item.id, true); sent++; continue; }
        if (r.offline) break;
        if (r.signIn) { signIn = true; break; }
        await updateOutbox({ ...item, tries: item.tries + 1, failed: r.error ?? "Didn't upload." });
      }
    } catch { /* storage hiccup: next round tries again */ }
    const left = await listOutbox();
    return { sent, left: left.length, failed: left.filter((i) => i.failed).length, signIn };
  })().finally(() => { running = null; });
  return running;
}

/** "Try again" on one that the server turned down. */
export async function retryItem(item: OutboxItem) {
  await updateOutbox({ ...item, failed: undefined });
  return flushOutbox();
}
