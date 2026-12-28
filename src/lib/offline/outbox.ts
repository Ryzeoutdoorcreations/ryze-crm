"use client";
/**
 * The outbox: saves made with no signal wait here, on the phone (IndexedDB), until they can be sent.
 * Each one carries the signed-in person's id so a save is only ever uploaded by the person who made it.
 * src/lib/offline/sync.ts sends them; src/components/offline/offline-status.tsx shows "Waiting to upload (N)".
 */

export type OutboxKind = "note" | "job_note" | "appt_status" | "appt_start" | "mod_call" | "step" | "drawing" | "media";
export type OutboxFile = { name: string; type: string; lastModified: number; blob: Blob };
export type OutboxItem = {
  /** Also the upload's receipt id, so a save that reached the server but lost its answer isn't saved twice */
  id: string;
  userId: string;
  kind: OutboxKind;
  /** What the person sees in the list, e.g. "Note for Jane Smith" */
  label: string;
  payload: Record<string, unknown>;
  files?: OutboxFile[];
  /** Same key = same thing (one drawing, one checklist step): a newer save replaces the waiting one */
  key?: string;
  createdAt: number;
  tries: number;
  /** Set when the server turned it down (not a signal problem), so it stops retrying until someone looks */
  failed?: string;
};

const DB = "ryze-offline", STORE = "outbox";
export const OUTBOX_EVENT = "ryze-outbox";
let me: string | null = null;

/** Who is signed in on this phone (set once by the app layout). */
export const setOutboxUser = (id: string) => { me = id; };
export const outboxUser = () => me;

export const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "id" }); };
    r.onsuccess = () => {
      const db = r.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      res(db);
    };
    r.onerror = () => { opening = null; rej(r.error); };
  });
  return opening;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise<T | undefined>((res, rej) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => res(req ? req.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
}

const changed = (detail: { queued?: OutboxItem; sent?: number } = {}) => {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(OUTBOX_EVENT, { detail }));
};

/** Everything waiting for this person (oldest first). */
export async function listOutbox(userId = me): Promise<OutboxItem[]> {
  if (!userId || typeof indexedDB === "undefined") return [];
  try {
    const all = (await tx<OutboxItem[]>("readonly", (s) => s.getAll())) ?? [];
    return all.filter((i) => i.userId === userId).sort((a, b) => a.createdAt - b.createdAt);
  } catch { return []; }
}

/** Keep a save on the phone until it can be sent. */
export async function enqueue(item: Omit<OutboxItem, "id" | "userId" | "createdAt" | "tries"> & { id?: string; createdAt?: number }): Promise<OutboxItem> {
  if (!me) throw new Error("Not signed in on this phone.");
  const full: OutboxItem = { ...item, id: item.id ?? newId(), userId: me, createdAt: item.createdAt ?? Date.now(), tries: 0 };
  if (full.key) {
    // a newer version of the same thing (the drawing, the checklist step) replaces the one waiting
    for (const old of await listOutbox()) if (old.key === full.key) await tx("readwrite", (s) => { s.delete(old.id); });
  }
  await tx("readwrite", (s) => { s.put(full); });
  changed({ queued: full });
  return full;
}

export async function updateOutbox(item: OutboxItem) { await tx("readwrite", (s) => { s.put(item); }); changed(); }
export async function removeOutbox(id: string, sent = false) { await tx("readwrite", (s) => { s.delete(id); }); changed(sent ? { sent: 1 } : {}); }

/** The waiting save with this key (e.g. "drawing:<id>"), if any. */
export async function findQueued(key: string) { return (await listOutbox()).find((i) => i.key === key) ?? null; }

/** A fetch that failed because there's no signal (not because the server said no). */
export const isNetworkError = (e: unknown) => (typeof navigator !== "undefined" && navigator.onLine === false) || e instanceof TypeError
  || /network|fetch|load failed|offline|timed? ?out/i.test(String((e as Error)?.message ?? ""));

export const looksOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

/** Files for the outbox (a File can be stored as is, but Safari is happier with plain Blobs plus their names). */
export const packFiles = (files: File[]): OutboxFile[] => files.map((f) => ({ name: f.name, type: f.type, lastModified: f.lastModified || Date.now(), blob: f }));
export const unpackFile = (f: OutboxFile) => new File([f.blob], f.name, { type: f.type, lastModified: f.lastModified });
