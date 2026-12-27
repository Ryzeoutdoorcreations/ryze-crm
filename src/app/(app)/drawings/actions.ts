"use server";
import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { cleanDrawing, cleanFills, cleanLook, CATEGORIES, type ShapeItem } from "@/lib/site-drawing";
import { drawingKits, drawingLineLooks, drawingSymbols, quoteFromDrawing, syncDrawingQuote, storeDrawingPicture, type StoredSymbol } from "@/lib/site-drawings";
import { censusSearch, locate } from "@/lib/geo";
import { searchPlaces } from "@/lib/places";
import { removeDrawingDesignPiece, storeDrawingDesign } from "@/lib/drawing-design-store";
import { PROPERTY_ORDER } from "@/lib/properties";
import { startRenders, type RenderInput } from "@/lib/drawing-renders";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function ownDrawing(drawingId: string, action: "view" | "create" | "edit" = "create") {
  const session = await requireAccess("quotes", action);
  const d = await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { id: true, customerId: true, name: true, quoteId: true } });
  if (!d) throw new Error("That drawing was deleted.");
  await assertCustomer(session, d.customerId);
  return { session, d };
}

/** New drawing for a customer, centered on their property. */
export async function createDrawing(formData: FormData) {
  const session = await requireAccess("quotes", "create");
  const customerId = str(formData, "customerId");
  await assertCustomer(session, customerId);
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, include: { properties: { orderBy: PROPERTY_ORDER },
    opportunities: { where: { stage: { isWon: false, isLost: false } }, orderBy: { updatedAt: "desc" }, take: 1, select: { id: true, propertyId: true } } } });
  const prop = c.properties.find((p) => p.id === str(formData, "propertyId")) ?? c.properties.find((p) => p.id === c.opportunities[0]?.propertyId) ?? c.properties[0] ?? null;
  const addr = prop?.street1 ? { street: prop.street1, city: prop.city, state: prop.state, zip: prop.zip }
    : c.billingStreet1 ? { street: c.billingStreet1, city: c.billingCity, state: c.billingState, zip: c.billingZip } : null;
  let center: [number, number] = [33.3062, -111.8413]; // Chandler, where Ryze is
  let zoom = 12;
  if (prop?.latitude != null && prop.longitude != null) { center = [prop.latitude, prop.longitude]; zoom = 20; }
  else if (addr) {
    const spot = [...(await locate([addr], 1)).values()][0];
    if (spot) { center = [spot.lat, spot.lng]; zoom = spot.approx ? 14 : 20; }
  }
  const count = await db.siteDrawing.count({ where: { customerId } });
  // "Site drawing for Option B" on a quote (David 2026-12-15): the drawing belongs to that option, and Make quote fills it in
  const optionId = str(formData, "optionId");
  const opt = optionId ? await db.quoteOption.findFirst({ where: { id: optionId, quoteId: str(formData, "quoteId"), quote: { customerId, status: "draft" } },
    select: { id: true, quoteId: true, quote: { select: { opportunityId: true } } } }) : null;
  const d = await db.siteDrawing.create({ data: { customerId, propertyId: prop?.id ?? null, opportunityId: opt?.quote.opportunityId ?? c.opportunities[0]?.id ?? null,
    name: str(formData, "name") || (count ? `Design ${count + 1}` : "Design"), data: { center, zoom, shapes: [], satellite: false, origin: center }, createdById: session.user.id, updatedById: session.user.id,
    ...(opt ? { quoteId: opt.quoteId, optionId: opt.id } : {}) } });
  await audit(session.user.id, "site_drawing", d.id, "create", { customerId, ...(opt ? { quoteId: opt.quoteId, optionId: opt.id } : {}) });
  redirect(`/drawings/${d.id}`);
}

/** Autosave from the drawing screen. */
export async function saveDrawing(drawingId: string, name: string, raw: unknown, opts: { sync?: boolean } = {}) {
  const { session } = await ownDrawing(drawingId);
  const data = cleanDrawing(raw);
  const before = opts.sync === false ? null : (await db.siteDrawing.findUnique({ where: { id: drawingId }, select: { data: true } }))?.data;
  await db.siteDrawing.update({ where: { id: drawingId }, data: { name: name.trim().slice(0, 80) || "Design", data, updatedById: session.user.id } });
  // the drawing's draft quote follows the edit (a shape taken off comes off the quote too, David 2026-12-16)
  let quote: number | null = null;
  if (opts.sync !== false) {
    try { quote = await syncDrawingQuote(drawingId, before, session.user.id); }
    catch (e) { console.error(`[drawing ${drawingId}] quote sync failed`, e); }
    if (quote !== null) revalidatePath("/quotes", "layout");
  }
  return { ok: true as const, savedAt: Date.now(), quote };
}

/** The drawing picture on its draft quote, after the quote lines followed an edit (the picture is drawn on the phone). */
export async function saveDrawingPicture(drawingId: string, image: string) {
  await ownDrawing(drawingId);
  const m = image.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/);
  if (!m) return { ok: false as const };
  const data = Buffer.from(m[2], "base64");
  if (data.length >= 5_000_000) return { ok: false as const };
  return { ok: await storeDrawingPicture(drawingId, { mime: m[1], data }) };
}

/**
 * "Realistic pictures" in View in 3D (David 2026-12-26): starts the realistic 3D view and top view of the design. They're made
 * in the background; the screen watches /drawings/[id]/renders for them.
 */
export async function makeRealistic(drawingId: string, input: RenderInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const { session } = await ownDrawing(drawingId);
  try {
    const r = await startRenders(drawingId, session.user.id, input);
    if (r.ok) await audit(session.user.id, "site_drawing", drawingId, "realistic_pictures", { look: input.look });
    return r;
  } catch (e) { console.error(`[realistic pictures ${drawingId}]`, e); return { ok: false, error: "Couldn't start the pictures. Try again in a minute." }; }
}

/**
 * Add image (David 2026-12-09): the picture reps trace over, e.g. a Moasure layout. Stored on the drawing row, not in its
 * data, so autosave stays small. `image` is a data URL (PNG / JPEG / WebP, at most ~4 MB). Returns the new version key
 * the editor puts in data.trace.v.
 */
export async function saveDrawingTrace(drawingId: string, image: string) {
  const { session, d } = await ownDrawing(drawingId, "create");
  const m = image.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { ok: false as const, error: "That file isn't a picture RyzeOS can use. Try a PNG or JPG." };
  const data = Buffer.from(m[2], "base64");
  if (data.length > 4_500_000) return { ok: false as const, error: "That picture is too big. Try a smaller screenshot." };
  await db.siteDrawing.update({ where: { id: d.id }, data: { traceMime: m[1], traceData: data, updatedById: session.user.id } });
  await audit(session.user.id, "site_drawing", d.id, "update", { traceImage: data.length });
  return { ok: true as const, v: Date.now().toString(36) };
}

/**
 * Satellite address search (David 2026-12-09): when the satellite opens on the wrong house, the rep types the right address
 * (or pastes "lat, lng") and picks it. Google first (best for new builds), then the free Census lookup.
 */
export async function findDrawingSpot(drawingId: string, query: string) {
  await ownDrawing(drawingId, "view");
  const q = query.trim().slice(0, 200);
  const ll = q.match(/^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/);
  if (ll) return { ok: true as const, spots: [{ label: q, lat: Number(ll[1]), lng: Number(ll[2]) }] };
  if (q.length < 4) return { ok: false as const, error: "Type the street address." };
  const google = await searchPlaces(q, 5);
  const spots = google.length ? google : await censusSearch(q);
  return spots.length ? { ok: true as const, spots } : { ok: false as const, error: "No address found. Check the spelling, or add the city." };
}

/** Remove image: takes the trace picture off the drawing (the editor drops data.trace and saves). */
export async function removeDrawingTrace(drawingId: string) {
  const { session, d } = await ownDrawing(drawingId, "create");
  await db.siteDrawing.update({ where: { id: d.id }, data: { traceMime: null, traceData: null, updatedById: session.user.id } });
  return { ok: true as const };
}

/**
 * "Make quote": saves, then fills in the quote. `image` is the drawing picture as a data URL (JPEG or PNG).
 * Never throws (David 2026-12-12): anything that goes wrong comes back as { ok: false, error } so the rep sees a real
 * message instead of Next's "error occurred in the Server Components render", and the cause is in the Netlify log.
 */
export async function makeQuoteFromDrawing(drawingId: string, name: string, raw: unknown, target: string, image: string | null) {
  let step = "checking the drawing";
  try {
    const { session } = await ownDrawing(drawingId, "create");
    step = "saving the drawing";
    await saveDrawing(drawingId, name, raw, { sync: false });
    let pic: { mime: string; data: Buffer } | null = null;
    const m = image?.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/);
    if (m) { const data = Buffer.from(m[2], "base64"); if (data.length < 5_000_000) pic = { mime: m[1], data }; }
    step = "filling in the quote";
    const r = await quoteFromDrawing(drawingId, session.user.id, target, pic);
    return { ok: true as const, ...r };
  } catch (e) {
    // redirect() / notFound() (signed out, no access) must still do their thing
    unstable_rethrow(e);
    console.error(`[make quote from drawing ${drawingId}] failed while ${step}:`, e);
    return { ok: false as const, error: quoteError(e, step) };
  }
}

/** Our own messages ("Nothing to quote yet…") as they are; database / code errors as a plain sentence plus a short detail. */
function quoteError(e: unknown, step: string) {
  const err = e as { name?: string; message?: string; code?: string };
  const msg = String(err?.message ?? e ?? "").trim();
  const technical = !msg || /^Prisma/.test(err?.name ?? "") || /^P\d{4}$/.test(err?.code ?? "") || msg.length > 180 || /\n|invocation|undefined|null|is not a function|Cannot read/i.test(msg);
  if (!technical) return msg;
  const detail = (err?.code ? `${err.code}: ` : "") + msg.split("\n").map((l) => l.trim()).filter(Boolean).slice(-1)[0]?.slice(0, 140);
  return `Couldn't make the quote (stuck ${step}). Your drawing is saved. Try again in a minute; if it keeps happening, send this to support: ${detail || "no details"}`;
}

export async function deleteDrawing(formData: FormData) {
  const { session, d } = await ownDrawing(str(formData, "drawingId"), "edit");
  await db.siteDrawing.delete({ where: { id: d.id } });
  await audit(session.user.id, "site_drawing", d.id, "delete", { name: d.name });
  revalidatePath(`/customers/${d.customerId}`);
  redirect(`/customers/${d.customerId}?drawing=deleted#drawings`);
}

/** Copies a drawing (e.g. to price a bigger or smaller version as Option B). */
export async function copyDrawing(formData: FormData) {
  const { session, d } = await ownDrawing(str(formData, "drawingId"), "create");
  const full = await db.siteDrawing.findUniqueOrThrow({ where: { id: d.id } });
  const copy = await db.siteDrawing.create({ data: { customerId: full.customerId, propertyId: full.propertyId, opportunityId: full.opportunityId,
    name: `${full.name} (copy)`.slice(0, 80), data: full.data ?? {}, traceMime: full.traceMime, traceData: full.traceData, createdById: session.user.id, updatedById: session.user.id } });
  await audit(session.user.id, "site_drawing", copy.id, "create", { name: copy.name, copiedFrom: d.id });
  // from the customer page: stay there, with the copy at the top of the list (David 2026-12-03)
  if (str(formData, "back") === "customer") { revalidatePath(`/customers/${full.customerId}`); redirect(`/customers/${full.customerId}?drawing=copied#drawings`); }
  redirect(`/drawings/${copy.id}`);
}

/** Managers: the items a new shape of this type starts with. */
export async function saveKit(category: string, items: ShapeItem[]) {
  const session = await requireAccess("quotes", "approve");
  if (!CATEGORIES.some((c) => c.key === category)) return { ok: false as const };
  const kits = await drawingKits();
  const clean = cleanDrawing({ shapes: [{ kind: "area", items, points: [] }] }).shapes[0]?.items ?? [];
  if (clean.length) kits[category] = clean; else delete kits[category];
  await setSetting("drawings.kits", JSON.stringify(kits), session.user.id);
  return { ok: true as const, kits };
}


// ───────────── Custom drawing shapes (Settings › Drawing shapes) ─────────────
async function writeSymbols(list: StoredSymbol[], userId: string) {
  await setSetting("drawings.symbols", JSON.stringify(list), userId);
  revalidatePath("/settings/drawing-shapes");
}

/** New custom shape: opens on the grid to draw it. */
export async function createSymbol(formData: FormData) {
  const session = await requireAccess("quotes", "approve");
  const list = await drawingSymbols();
  const id = Math.random().toString(36).slice(2, 12);
  const center: [number, number] = [33.3062, -111.8413];
  list.push({ id, name: str(formData, "name").slice(0, 80) || `Shape ${list.length + 1}`, data: { center, zoom: 20, shapes: [], satellite: false, origin: center }, productIds: [], updatedAt: Date.now() });
  await writeSymbols(list, session.user.id);
  redirect(`/settings/drawing-shapes/${id}`);
}

/** Autosave from the shape's drawing screen. */
export async function saveSymbol(id: string, name: string, raw: unknown) {
  const session = await requireAccess("quotes", "approve");
  const list = await drawingSymbols(), s = list.find((x) => x.id === id);
  if (!s) throw new Error("That shape was deleted.");
  s.name = name.trim().slice(0, 80) || s.name; s.data = { ...cleanDrawing(raw), satellite: false }; s.updatedAt = Date.now();
  await writeSymbols(list, session.user.id);
  return { ok: true as const, savedAt: Date.now() };
}

/** The price book items drawn as this shape. An item can only have one shape, so it comes off any other. */
export async function setSymbolProducts(id: string, productIds: string[]) {
  const session = await requireAccess("quotes", "approve");
  const list = await drawingSymbols(), ids = [...new Set(productIds.filter((x) => typeof x === "string"))].slice(0, 200);
  for (const s of list) s.productIds = s.id === id ? ids : s.productIds.filter((p) => !ids.includes(p));
  await writeSymbols(list, session.user.id);
  return { ok: true as const };
}

/** Shapes library settings for one of Ryze's own shapes (David 2026-12-10): its group, in or out, one piece or outlines. */
export async function setSymbolLibrary(id: string, opts: { group?: string | null; hideInLibrary?: boolean; asOutlines?: boolean }) {
  const session = await requireAccess("quotes", "approve");
  const list = await drawingSymbols(), s = list.find((x) => x.id === id);
  if (!s) throw new Error("That shape was deleted.");
  if (opts.group !== undefined) s.group = typeof opts.group === "string" && opts.group.trim() ? opts.group.trim().slice(0, 40) : null;
  if (opts.hideInLibrary !== undefined) s.hideInLibrary = opts.hideInLibrary === true || undefined;
  if (opts.asOutlines !== undefined) s.asOutlines = opts.asOutlines === true || undefined;
  await writeSymbols(list, session.user.id);
  return { ok: true as const };
}

/** Built-in library shapes taken out of (or put back in) the Shapes library. */
export async function setLibraryHidden(keys: string[]) {
  const session = await requireAccess("quotes", "approve");
  const clean = [...new Set((Array.isArray(keys) ? keys : []).filter((k) => typeof k === "string" && /^[\w:-]{1,60}$/.test(k)))].slice(0, 500);
  await setSetting("drawings.libraryHidden", JSON.stringify(clean), session.user.id);
  revalidatePath("/settings/drawing-shapes");
  return { ok: true as const };
}

export async function deleteSymbol(formData: FormData) {
  const session = await requireAccess("quotes", "approve");
  const id = str(formData, "id");
  await writeSymbols((await drawingSymbols()).filter((x) => x.id !== id), session.user.id);
  await audit(session.user.id, "drawing_symbol", id, "delete", {});
}

/** Managers: the fill colours & textures the Fill tool offers (Settings › Drawing shapes). null puts the built-in set back. */
export async function saveDrawingFills(list: unknown) {
  const session = await requireAccess("quotes", "approve");
  const clean = list === null ? null : cleanFills(list);
  await setSetting("drawings.fills", clean === null ? "" : JSON.stringify(clean), session.user.id);
  await audit(session.user.id, "drawing_fills", "all", "update", { count: clean?.length ?? "default" });
  revalidatePath("/settings/drawing-shapes");
  return { ok: true as const };
}

/** Managers: the line look (colour, dashes) new lines drawn with this price book item start with. null clears it. */
export async function saveLineLook(productId: string, look: unknown) {
  const session = await requireAccess("quotes", "approve");
  const looks = await drawingLineLooks(), clean = cleanLook(look);
  if (clean) looks[productId.slice(0, 40)] = clean; else delete looks[productId];
  await setSetting("drawings.lineLooks", JSON.stringify(looks), session.user.id);
  revalidatePath("/settings/drawing-shapes");
  return { ok: true as const };
}

/**
 * Autosave from the Pergola / Outdoor kitchen / Fire pit builders opened inside the drawing (David 2026-12-05): onto the
 * drawing's draft quote (with its quote lines), or kept with the drawing until "Make quote".
 */
export async function saveDrawingDesign(drawingId: string, kind: "pergola" | "bbq", json: string, snapshot: string | null, index = 0): Promise<{ ok: boolean; error?: string }> {
  try {
    const { session, d } = await ownDrawing(drawingId);
    if (kind !== "pergola" && kind !== "bbq") return { ok: false, error: "Unknown design." };
    let raw: unknown;
    try { raw = JSON.parse(json); } catch { return { ok: false, error: "Couldn't read the design." }; }
    const r = await storeDrawingDesign(drawingId, d.customerId, session.user.id, kind, raw, snapshot, index);
    if (r.quoteId) revalidatePath(`/quotes/${r.quoteId}`);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message || "Couldn't save." }; }
}

/**
 * Delete a pergola, outdoor kitchen island or fire pit built with the 3D tools from the drawing (David 2026-12-17): it
 * comes off the drawing's draft quote too, so the quote stops pricing it and stops asking for its materials.
 */
export async function deleteDrawingDesign(drawingId: string, kind: "pergola" | "island" | "firepit", index: number): Promise<{ ok: boolean; error?: string }> {
  try {
    const { session, d } = await ownDrawing(drawingId);
    if (!["pergola", "island", "firepit"].includes(kind) || !Number.isInteger(index) || index < 0) return { ok: false, error: "Unknown design." };
    const r = await removeDrawingDesignPiece(drawingId, d.customerId, session.user.id, { kind, index });
    await audit(session.user.id, "site_drawing", drawingId, "design_deleted", { kind, index, quoteId: r.quoteId });
    if (r.quoteId) revalidatePath(`/quotes/${r.quoteId}`);
    return { ok: true };
  } catch (e) { return { ok: false, error: (e as Error).message || "Couldn't delete it." }; }
}
