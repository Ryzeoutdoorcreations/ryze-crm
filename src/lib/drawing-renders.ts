/**
 * Realistic pictures of a site drawing (David 2026-12-26), on the server: starts a set, keeps the results, counts the cost.
 *
 * The AI takes longer than a page request may run, so on Netlify it happens in a background worker
 * (netlify/functions/drawing-render-background.mts), which talks to /api/public/drawing-renders. Settings › AI assistant's
 * switch and monthly limit cover these pictures too. Google gets the 3D picture and the material names, never the customer.
 */
import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { db } from "./db";
import { getSetting } from "./settings";
import { monthSpend } from "./ai/assistant";
import { cleanDrawing, cleanProductDraw } from "./site-drawing";
import { cleanLabels, materialsOf, RENDER_STALE_MS, renderPrompt, standingOf, type RenderLook, type RenderRow, type RenderView } from "./realistic";
import { IMAGE_MODEL, paintSet, type Painted, type RenderJob } from "./realistic-ai";

export const rendersReady = () => !!process.env.GEMINI_API_KEY?.trim();
/** Sets kept per drawing: older ones go when a new one is made. */
const KEEP_SETS = 4;
const HOURLY = 40;

export const rendersKey = () => createHmac("sha256", process.env.AUTH_SECRET ?? "").update("ryze-drawing-renders").digest("hex");
export function rendersKeyOk(given: string | null) {
  if (!process.env.AUTH_SECRET || !given) return false;
  const a = Buffer.from(given), b = Buffer.from(rendersKey());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Why pictures can't be made right now, or null. */
export async function rendersBlocked(): Promise<string | null> {
  if (!rendersReady()) return "Realistic pictures aren't turned on yet. An owner needs to add the Google key (Settings › AI assistant has the steps).";
  const [on, budget, spent] = await Promise.all([getSetting("ai.enabled"), getSetting("ai.monthlyBudget"), monthSpend()]);
  if (!on) return "AI is turned off right now. An owner can turn it on in Settings › AI assistant.";
  if (spent >= (Number(budget) || 0)) return "AI has reached this month's spending limit. An owner can raise it in Settings › AI assistant.";
  return null;
}

export async function listRenders(drawingId: string): Promise<RenderRow[]> {
  const rows = await db.drawingRender.findMany({ where: { drawingId }, orderBy: { createdAt: "desc" }, select: { id: true, setId: true, view: true, look: true, status: true, error: true, labels: true, designKey: true, createdAt: true } });
  return rows.map((r) => {
    const dead = r.status === "working" && Date.now() - r.createdAt.getTime() > RENDER_STALE_MS;
    return { id: r.id, setId: r.setId, view: r.view as RenderView, look: r.look as RenderLook, status: dead ? "failed" : (r.status as RenderRow["status"]), error: dead ? "This one never finished. Try again." : r.error,
      labels: cleanLabels(r.labels), designKey: r.designKey, at: r.createdAt.getTime() };
  });
}

/** This site's own address for the worker to call back: the deploy preview's when on one. Only Ryze's own hosts, as our key goes there. */
async function siteBase() {
  const h = await headers(), host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase();
  return /^((www\.)?ryzeos\.net|([a-z0-9-]+--)?ryzecrm\.netlify\.app)$/.test(host) ? `https://${host}` : process.env.URL ?? "https://ryzeos.net";
}

export type RenderInput = { look: RenderLook; designKey: string; pictures: { view: RenderView; image: string; labels: unknown }[] };

export async function startRenders(drawingId: string, userId: string, input: RenderInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const blocked = await rendersBlocked();
  if (blocked) return { ok: false, error: blocked };
  const look: RenderLook = input?.look === "evening" ? "evening" : "day";
  const pics = (Array.isArray(input?.pictures) ? input.pictures : []).slice(0, 2).flatMap((p) => {
    const m = typeof p?.image === "string" ? p.image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/) : null, data = m ? Buffer.from(m[1], "base64") : null;
    return data && data.length > 1000 && data.length < 1_500_000 && (p.view === "3d" || p.view === "top") ? [{ view: p.view, data, labels: cleanLabels(p.labels) }] : [];
  });
  if (!pics.length) return { ok: false, error: "Couldn't take the picture of the 3D view. Close it, open it again and retry." };
  const recent = await db.drawingRender.findMany({ where: { OR: [{ drawingId, status: "working", createdAt: { gte: new Date(Date.now() - RENDER_STALE_MS) } }, { createdById: userId, createdAt: { gte: new Date(Date.now() - 3600_000) } }] }, select: { drawingId: true, status: true, createdById: true, createdAt: true } });
  if (recent.some((r) => r.drawingId === drawingId && r.status === "working" && Date.now() - r.createdAt.getTime() < RENDER_STALE_MS)) return { ok: false, error: "Pictures of this design are already being made." };
  if (recent.filter((r) => r.createdById === userId).length >= HOURLY) return { ok: false, error: "That's a lot of pictures for one hour. Try again a little later." };

  const d = await db.siteDrawing.findUniqueOrThrow({ where: { id: drawingId }, select: { data: true } });
  const data = cleanDrawing(d.data), ids = [...new Set(data.shapes.flatMap((s) => s.items.map((i) => i.productId)))];
  const products = await db.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, unit: true, section: true, drawing: true } });
  const prods = new Map(products.map((p) => [p.id, { name: p.name, unit: p.unit, section: p.section, draw: cleanProductDraw(p.drawing) }]));
  const materials = materialsOf(data, prods), standing = standingOf(data, prods);
  const setId = randomUUID();
  await db.drawingRender.createMany({ data: pics.map((p) => ({ drawingId, setId, view: p.view, look, guide: p.data, labels: p.labels, prompt: renderPrompt(p.view, look, materials, standing), designKey: String(input.designKey ?? "").slice(0, 40) || null, createdById: userId })) });

  if (process.env.NETLIFY && process.env.AUTH_SECRET) {
    const base = await siteBase();
    const ok = await fetch(`${base}/.netlify/functions/drawing-render-background`, { method: "POST", headers: { "Content-Type": "application/json", "x-ryze-key": rendersKey() }, body: JSON.stringify({ setId, base }) }).then((r) => r.ok).catch(() => false);
    if (!ok) { await db.drawingRender.updateMany({ where: { setId }, data: { status: "failed", error: "The picture maker didn't start. Try again." } }); return { ok: false, error: "The picture maker didn't start. Try again in a minute." }; }
  } else after(async () => { // local development: right here
    const job = await renderJob(setId);
    if (job) await paintSet(job, async (id, p) => { await savePart(id, Buffer.from(p.data, "base64"), true); await finishRender(id, p); }, failRender);
  });
  return { ok: true };
}

export async function renderJob(setId: string): Promise<RenderJob | null> {
  // the 3D view first: the top view is matched to it
  const rows = await db.drawingRender.findMany({ where: { setId, status: "working" }, orderBy: { view: "asc" }, select: { id: true, prompt: true, guide: true } });
  return rows.length ? { model: IMAGE_MODEL, items: rows.map((r) => ({ id: r.id, prompt: r.prompt, guide: Buffer.from(r.guide).toString("base64") })) } : null;
}

/** The picture arrives in pieces (a finished 2K photo can be bigger than one request may be). */
export async function savePart(id: string, part: Buffer, first: boolean) {
  if (first) await db.drawingRender.updateMany({ where: { id, status: "working" }, data: { data: part } });
  else await db.$executeRaw`UPDATE "DrawingRender" SET "data" = "data" || ${part} WHERE "id" = ${id} AND "status" = 'working'`;
}

export async function finishRender(id: string, p: Omit<Painted, "data">) {
  const r = await db.drawingRender.findUnique({ where: { id }, select: { drawingId: true, createdById: true, status: true } });
  if (!r || r.status !== "working") return;
  await db.drawingRender.update({ where: { id }, data: { status: "done", mime: p.mime === "image/png" ? "image/png" : "image/jpeg", error: null } });
  await db.aiUsage.create({ data: { userId: r.createdById, model: `img:${IMAGE_MODEL}`, inputTokens: p.inputTokens, outputTokens: p.outputTokens, costMicros: p.costMicros } }).catch((e) => console.error("render usage", e));
  const sets = [...new Set((await db.drawingRender.findMany({ where: { drawingId: r.drawingId }, orderBy: { createdAt: "desc" }, select: { setId: true } })).map((x) => x.setId))];
  if (sets.length > KEEP_SETS) await db.drawingRender.deleteMany({ where: { drawingId: r.drawingId, setId: { in: sets.slice(KEEP_SETS) } } });
}

export async function failRender(id: string, error: string) {
  console.error(`[drawing render ${id}]`, error);
  await db.drawingRender.updateMany({ where: { id, status: "working" }, data: { status: "failed", data: null, error: error.slice(0, 300) } });
}
