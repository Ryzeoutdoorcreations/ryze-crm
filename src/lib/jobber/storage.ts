/**
 * Permanent storage for files copied out of Jobber.
 *  1. Supabase Storage (private bucket "jobber-files") when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set.
 *  2. Otherwise Netlify Blobs (store "jobber-files"), which the site already uses for photos.
 *  3. Otherwise (local test copies) the database row itself.
 * The service key stays on the server; files are only ever served through /api/jobber/files/<id> after a login check.
 */
import "server-only";

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "jobber-files";
const supa = () => {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, ""), key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
};

let bucketReady = false;
async function ensureBucket(s: { url: string; key: string }) {
  if (bucketReady) return;
  const res = await fetch(`${s.url}/storage/v1/bucket`, { method: "POST", headers: { Authorization: `Bearer ${s.key}`, apikey: s.key, "Content-Type": "application/json" },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }) });
  // 409 / "already exists" is fine
  if (!res.ok && res.status !== 409 && !/exist/i.test(await res.text())) throw new Error(`Supabase Storage: couldn't make the ${BUCKET} bucket (${res.status})`);
  bucketReady = true;
}

async function blobs() {
  if (!process.env.NETLIFY && !process.env.NETLIFY_BLOBS_CONTEXT) return null;
  try {
    const { getStore } = await import("@netlify/blobs");
    return getStore({ name: "jobber-files", consistency: "strong" });
  } catch { return null; }
}

export function storageKind(): "supabase" | "blobs" | "db" {
  return supa() ? "supabase" : process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT ? "blobs" : "db";
}

/** Saves bytes; returns where they went. "db" means the caller keeps them on the row. */
export async function putFile(key: string, bytes: Buffer, contentType: string): Promise<{ storage: "supabase" | "blobs" | "db"; storageKey: string }> {
  const s = supa();
  if (s) {
    await ensureBucket(s);
    const res = await fetch(`${s.url}/storage/v1/object/${BUCKET}/${encodeURI(key)}`, {
      method: "POST", headers: { Authorization: `Bearer ${s.key}`, apikey: s.key, "Content-Type": contentType || "application/octet-stream", "x-upsert": "true" },
      body: new Uint8Array(bytes),
    });
    if (!res.ok) throw new Error(`Supabase Storage upload failed (${res.status}): ${(await res.text()).slice(0, 120)}`);
    return { storage: "supabase", storageKey: key };
  }
  const b = await blobs();
  if (b) {
    await b.set(key, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    return { storage: "blobs", storageKey: key };
  }
  return { storage: "db", storageKey: key };
}

export async function getFile(f: { storage: string | null; storageKey: string | null; data?: Uint8Array | null }): Promise<Uint8Array | null> {
  if (f.storage === "db") return f.data ? new Uint8Array(f.data) : null;
  if (!f.storageKey) return null;
  if (f.storage === "supabase") {
    const s = supa();
    if (!s) return null;
    const res = await fetch(`${s.url}/storage/v1/object/${BUCKET}/${encodeURI(f.storageKey)}`, { headers: { Authorization: `Bearer ${s.key}`, apikey: s.key } });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  }
  if (f.storage === "blobs") {
    const b = await blobs();
    const ab = b ? await b.get(f.storageKey, { type: "arrayBuffer" }).catch(() => null) : null;
    return ab ? new Uint8Array(ab) : null;
  }
  return null;
}

export async function deleteFile(f: { storage: string | null; storageKey: string | null }) {
  if (!f.storageKey) return;
  if (f.storage === "supabase") {
    const s = supa();
    if (s) await fetch(`${s.url}/storage/v1/object/${BUCKET}`, { method: "DELETE", headers: { Authorization: `Bearer ${s.key}`, apikey: s.key, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [f.storageKey] }) }).catch(() => {});
  } else if (f.storage === "blobs") {
    const b = await blobs();
    await b?.delete(f.storageKey).catch(() => {});
  }
}
