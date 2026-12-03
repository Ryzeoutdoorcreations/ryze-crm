"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { setSetting } from "@/lib/settings";
import { cleanDrawing, CATEGORIES, type ShapeItem } from "@/lib/site-drawing";
import { drawingKits, quoteFromDrawing } from "@/lib/site-drawings";
import { locate } from "@/lib/geo";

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
  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, include: { properties: { orderBy: { createdAt: "asc" } },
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
  const d = await db.siteDrawing.create({ data: { customerId, propertyId: prop?.id ?? null, opportunityId: c.opportunities[0]?.id ?? null,
    name: str(formData, "name") || (count ? `Design ${count + 1}` : "Design"), data: { center, zoom, shapes: [], satellite: false, origin: center }, createdById: session.user.id, updatedById: session.user.id } });
  await audit(session.user.id, "site_drawing", d.id, "create", { customerId });
  redirect(`/drawings/${d.id}`);
}

/** Autosave from the drawing screen. */
export async function saveDrawing(drawingId: string, name: string, raw: unknown) {
  const { session } = await ownDrawing(drawingId);
  const data = cleanDrawing(raw);
  await db.siteDrawing.update({ where: { id: drawingId }, data: { name: name.trim().slice(0, 80) || "Design", data, updatedById: session.user.id } });
  return { ok: true as const, savedAt: Date.now() };
}

/** "Make quote": saves, then fills in the quote. `image` is the drawing picture as a data URL (JPEG or PNG). */
export async function makeQuoteFromDrawing(drawingId: string, name: string, raw: unknown, target: string, image: string | null) {
  const { session } = await ownDrawing(drawingId, "create");
  await saveDrawing(drawingId, name, raw);
  let pic: { mime: string; data: Buffer } | null = null;
  const m = image?.match(/^data:(image\/(?:png|jpeg));base64,(.+)$/);
  if (m) { const data = Buffer.from(m[2], "base64"); if (data.length < 5_000_000) pic = { mime: m[1], data }; }
  try {
    const r = await quoteFromDrawing(drawingId, session.user.id, target, pic);
    revalidatePath(`/quotes/${r.quoteId}`);
    return { ok: true as const, ...r };
  } catch (e) { return { ok: false as const, error: (e as Error).message }; }
}

export async function deleteDrawing(formData: FormData) {
  const { session, d } = await ownDrawing(str(formData, "drawingId"), "edit");
  await db.siteDrawing.delete({ where: { id: d.id } });
  await audit(session.user.id, "site_drawing", d.id, "delete", { name: d.name });
  redirect(`/customers/${d.customerId}?drawing=deleted#drawings`);
}

/** Copies a drawing (e.g. to price a bigger or smaller version as Option B). */
export async function copyDrawing(formData: FormData) {
  const { session, d } = await ownDrawing(str(formData, "drawingId"), "create");
  const full = await db.siteDrawing.findUniqueOrThrow({ where: { id: d.id } });
  const copy = await db.siteDrawing.create({ data: { customerId: full.customerId, propertyId: full.propertyId, opportunityId: full.opportunityId,
    name: `${full.name} (copy)`.slice(0, 80), data: full.data ?? {}, createdById: session.user.id, updatedById: session.user.id } });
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

