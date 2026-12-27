// Background worker: makes the realistic pictures of a site drawing (started by startRenders in src/lib/drawing-renders.ts).
// The AI takes longer than a normal page request may run, so it's called from here (background functions may run up to
// 15 minutes) and the site does the rest at /api/public/drawing-renders.
import { createHmac } from "node:crypto";
import { paintSet, type RenderJob } from "../../src/lib/realistic-ai";

/** Netlify takes at most ~4.5 MB of raw bytes in one request. */
const PART = 3_000_000;

export default async (req: Request) => {
  const key = createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-drawing-renders").digest("hex");
  if (!process.env.AUTH_SECRET || req.headers.get("x-ryze-key") !== key) return;
  const { setId, base } = (await req.json().catch(() => ({}))) as { setId?: string; base?: string };
  if (!setId || !base) return;
  const site = async (step: string, id: string, body: BodyInit = "{}", n = 0) => {
    const r = await fetch(`${base}/api/public/drawing-renders?step=${step}&id=${encodeURIComponent(id)}&n=${n}`, { method: "POST", body, headers: { "Content-Type": typeof body === "string" ? "application/json" : "application/octet-stream", "x-ryze-key": key } });
    if (!r.ok) throw new Error(`Couldn't save the picture (${step} ${r.status}).`);
    return r;
  };
  const job = (await (await site("prepare", setId)).json()) as RenderJob & { skip?: boolean };
  if (job.skip) return;
  await paintSet(job, async (id, p) => {
    const bytes = Buffer.from(p.data, "base64");
    for (let n = 0; n * PART < bytes.length; n++) await site("part", id, new Uint8Array(bytes.subarray(n * PART, (n + 1) * PART)), n);
    await site("finish", id, JSON.stringify({ mime: p.mime, inputTokens: p.inputTokens, outputTokens: p.outputTokens, costMicros: p.costMicros }));
  }, async (id, error) => { console.error("drawing render", id, error); await site("fail", id, JSON.stringify({ error })).catch(() => {}); });
};
