// Sends a Social calendar video to Instagram when a post goes out (src/lib/social-media.ts makes the signed link).
// Regular functions can only answer with a few MB, and videos are often 50 to 300 MB, so this edge function streams the
// video's 4 MB pieces straight out of Netlify Blobs. The link carries everything it needs (blob key, pieces, size,
// type, expiry), signed with AUTH_SECRET, so it never touches the database.
import { getStore } from "@netlify/blobs";

declare const Netlify: { env: { get(name: string): string | undefined } };

type Ticket = { id: string; k?: string; n?: number; s?: number; m?: string; e: number };

const b64uToBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const bytesToB64u = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function read(token: string): Promise<Ticket | null> {
  const [payload, sig] = token.split(".");
  const secret = Netlify.env.get("AUTH_SECRET");
  if (!payload || !sig || !secret) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const want = bytesToB64u(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`ryze-social:${payload}`)));
  if (want.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return null;
  try {
    const t = JSON.parse(new TextDecoder().decode(b64uToBytes(payload))) as Ticket;
    return t.e * 1000 > Date.now() ? t : null;
  } catch { return null; }
}

export default async (req: Request) => {
  const token = new URL(req.url).pathname.split("/").pop() ?? "";
  const t = await read(token);
  // Not a video in Blobs (or a bad link): let the regular route answer (it knows the database fallbacks).
  if (!t) return new Response("Link expired", { status: 404 });
  if (!t.k || !t.n || !t.s) return Response.redirect(new URL(`/api/public/social/${token}`, req.url).toString(), 302);
  const store = getStore({ name: "photos", consistency: "strong" });
  const type = /^video\/(mp4|quicktime|x-m4v)$/.test(t.m ?? "") ? t.m! : "video/mp4";
  const headers = { "Content-Type": type, "Content-Length": String(t.s), "Accept-Ranges": "none", "Cache-Control": "public, max-age=3600" };
  if (req.method === "HEAD") return new Response(null, { headers });
  let i = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(ctl) {
      if (i >= t.n!) return ctl.close();
      const piece = await store.get(`${t.k}/chunk/${i++}`, { type: "arrayBuffer" });
      if (!piece) return ctl.error(new Error("missing piece"));
      ctl.enqueue(new Uint8Array(piece));
    },
  });
  return new Response(body, { headers });
};

export const config = { path: "/api/public/ig-video/*" };
