/**
 * Realistic pictures of a site drawing (David 2026-12-26): shared by the 3D view (browser) and the server. No database code here.
 *
 * The AI only paints: it gets a plain picture of the rep's own 3D model and makes it look like a photo. The measurements are
 * never left to the AI (it misspells and makes up numbers): RyzeOS works out where they go and draws them on top.
 */
import { categoryOf, categoryForProduct, isOutline, paverOf, symbolFt, type DrawingData, type ProductDraw, type Shape } from "./site-drawing";

export type RenderView = "3d" | "top";
export type RenderLook = "day" | "evening";
export const RENDER_VIEWS: { key: RenderView; label: string }[] = [{ key: "3d", label: "3D view" }, { key: "top", label: "Top view" }];
/** Every picture is made at this shape (3:2), so the labels' 0..1 positions fit both the 3D picture and the AI's. */
export const GUIDE_W = 1536, GUIDE_H = 1024;
/** A set still "working" after this long has died (the worker stops itself sooner). */
export const RENDER_STALE_MS = 8 * 60_000;

/** Where a measurement goes on the picture, as fractions of its width and height. */
export type RenderLabel =
  | { t: "pill"; text: string; sub?: string; x: number; y: number }
  | { t: "arrow"; text: string; x1: number; y1: number; x2: number; y2: number };

export type RenderRow = { id: string; setId: string; view: RenderView; look: RenderLook; status: "working" | "done" | "failed"; error: string | null; labels: RenderLabel[]; designKey: string | null; at: number };

const inPic = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= -0.05 && n <= 1.05;
const words = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 60) : "");
/** Labels as saved: anything that isn't one is dropped. */
export function cleanLabels(raw: unknown): RenderLabel[] {
  const out: RenderLabel[] = [];
  for (const l of Array.isArray(raw) ? raw.slice(0, 80) : []) {
    const o = l as Record<string, unknown> | null, text = words(o?.text);
    if (!o || !text) continue;
    if (o.t === "pill" && inPic(o.x) && inPic(o.y)) { const sub = words(o.sub); out.push({ t: "pill", text, ...(sub ? { sub } : {}), x: o.x, y: o.y }); }
    else if (o.t === "arrow" && inPic(o.x1) && inPic(o.y1) && inPic(o.x2) && inPic(o.y2)) out.push({ t: "arrow", text, x1: o.x1, y1: o.y1, x2: o.x2, y2: o.y2 });
  }
  return out;
}

/** Changes when the design does (not when the rep only pans or zooms). */
export function designKeyOf(shapes: Shape[], models: DrawingData["models"]) {
  const s = JSON.stringify([shapes.filter((x) => x.kind !== "text" && x.category !== "dimension"), models ?? []]);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${s.length.toString(36)}-${h.toString(36)}`;
}

type Prod = { name: string; unit: string; section?: string | null; draw?: ProductDraw | null };
/** What each thing in the picture is made of, in words. Product and material names only: nothing about the customer. */
export function materialsOf(data: DrawingData, products: Map<string, Prod>): string[] {
  const out = new Map<string, number>();
  for (const s of data.shapes) {
    if (!s.points.length || s.kind === "text" || isOutline(s.category) || ["dimension", "demo", "drip", "reference", "reference_line", "door", "kitchen3d"].includes(s.category)) continue;
    const p = s.items[0] ? products.get(s.items[0].productId) : undefined;
    const key = /_other$/.test(s.category) && p ? categoryForProduct({ name: p.name, unit: p.unit, section: p.section ?? null, draw: p.draw ?? null } as Parameters<typeof categoryForProduct>[0]) : s.category;
    const plain = key === "house" ? "the house (single story, stucco walls, tile roof)" : key === "cutout" ? "swimming pool (the blue area)" : key === "patio" ? "covered patio attached to the house"
      : key === "structure" ? "stucco wall" : key === "turf" ? "artificial turf" : categoryOf(key).label.replace(/ \(.*\)$/, "").toLowerCase();
    const colour = s.kind === "area" || s.dash === "brick" ? paverOf(s)?.name : null;
    const size = s.kind === "count" && key === "tree" ? `, about ${Math.round(symbolFt(s))} ft wide` : "";
    const line = `${plain}${p ? `: ${p.name.replace(/\s+/g, " ").trim().slice(0, 80)}` : ""}${colour ? ` (${colour} colour)` : ""}${size}`;
    out.set(line, (out.get(line) ?? 0) + (s.kind === "count" ? s.points.length : 0));
  }
  return [...out].slice(0, 40).map(([l, n]) => (n > 1 ? `${l} × ${n}` : l));
}

/** What the AI is told. `matched` = it also gets the finished 3D picture, so both views show the same yard. */
export function renderPrompt(view: RenderView, look: RenderLook, materials: string[]) {
  return [
    `Turn the FIRST image, a plain computer model of a backyard design, into a photorealistic picture that looks like a professional architectural photo${view === "top" ? " taken from a drone looking down at the yard" : ""}.`,
    "This picture shows a homeowner exactly what they are buying, so the layout must match the model:",
    "- Keep the same camera position, angle, crop and perspective. Every edge, corner and object stays in exactly the same place and at the same size.",
    "- Do not add, remove, move, resize or reshape anything the model shows: surfaces, borders, walls, pool, pergola, kitchen, fire pit, trees, plants or lights.",
    "- Do not add things the model does not have: no extra furniture, pools, planters, flower beds, people, pets or cars.",
    "- Keep each material's colour and pattern (paver pattern and direction, turf green, rock colour, metal colours).",
    "Make the materials, plants, water, shadows and light look real. The house in the model is only a simple block: keep its walls, roof shape, windows and doors where they are, and make it look like a real Arizona home.",
    "Empty beige ground around the design is plain desert dirt; the background past the yard is a quiet Phoenix-area neighborhood.",
    materials.length ? `What is in the design:\n${materials.map((m) => `- ${m}`).join("\n")}` : "",
    look === "evening" ? "Time of day: just after sunset, deep blue sky, warm glow from the windows and from the lights that are in the model." : "Time of day: a clear, sunny late afternoon with soft shadows and a blue sky.",
    "Do not write any text, numbers, labels, arrows, logos or watermarks on the picture.",
  ].filter(Boolean).join("\n");
}
export const MATCH_PROMPT = "The SECOND image is a finished photo of this same yard from another angle. Use it only for the look: the same house colours, materials, plants and light. Take the camera angle and layout from the FIRST image.";
