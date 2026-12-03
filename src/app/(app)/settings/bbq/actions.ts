"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";
import { DEFAULT_BBQ_CHOICES, DEFAULT_BBQ_COSTS, DEFAULT_BBQ_PRICES, isFirepitKit, isIslandBase, isKitchenProduct, KIND_INFO, parseKindOverrides, shortName, type AccessoryKind } from "@/lib/bbq-design";
import { bbqListEdits } from "@/lib/bbq";
import { db } from "@/lib/db";
import { requirePriceBookAdmin } from "../price-book/actions";

const KEYS = { counterStyles: "bbq.counterStyles", counterColors: "bbq.counterColors", stuccoColors: "bbq.stuccoColors", stoneColors: "bbq.stoneColors" } as const;

/** Saves the BBQ island builder's lists and prices (Settings > BBQ island designer). An emptied box goes back to the starter list. */
export async function saveBbqSettingsAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  for (const [field, key] of Object.entries(KEYS) as [keyof typeof KEYS, (typeof KEYS)[keyof typeof KEYS]][]) {
    const text = String(f.get(field) ?? "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n").slice(0, 4000);
    await setSetting(key, text || DEFAULT_BBQ_CHOICES[field], user.id);
  }
  for (const k of Object.keys(DEFAULT_BBQ_PRICES) as (keyof typeof DEFAULT_BBQ_PRICES)[]) {
    const raw = String(f.get(`price.${k}`) ?? "").replace(/[$,\s]/g, "");
    const n = raw === "" ? DEFAULT_BBQ_PRICES[k] : Number(raw);
    if (Number.isFinite(n) && n >= 0) await setSetting(`bbq.price.${k}`, Math.round(n * 100) / 100, user.id);
  }
  for (const k of Object.keys(DEFAULT_BBQ_COSTS) as (keyof typeof DEFAULT_BBQ_COSTS)[]) {
    const raw = String(f.get(`cost.${k}`) ?? "").replace(/[$,\s]/g, "");
    const n = raw === "" ? DEFAULT_BBQ_COSTS[k] : Number(raw);
    if (Number.isFinite(n) && n >= 0) await setSetting(`bbq.cost.${k}`, Math.round(n * 100) / 100, user.id);
  }
  await audit(user.id, "setting", "bbq", "update");
  revalidatePath("/settings/bbq");
  redirect(`/settings/bbq?ok=${encodeURIComponent("Saved. Reps see the changes the next time they open the BBQ island builder.")}`);
}

// ── The builder's "Grill & accessories" list (David 2026-12-03: add or remove items from Settings) ──
const listBack = (msg: string, kind: "done" | "error" = "done"): never => redirect(`/settings/bbq?${kind}=${encodeURIComponent(msg)}#accessories`);
async function editList(userId: string, change: (e: { added: Set<string>; removed: Set<string> }) => void) {
  const e = await bbqListEdits();
  change(e);
  await setSetting("bbq.addedProducts", [...e.added].join("\n"), userId);
  await setSetting("bbq.removedProducts", [...e.removed].join("\n"), userId);
  revalidatePath("/settings/bbq");
}
const productId = async (f: FormData) => {
  const id = String(f.get("id") ?? "").trim();
  const p = id ? await db.product.findUnique({ where: { id }, select: { id: true, name: true, section: true } }) : null;
  if (!p) listBack("That price book item wasn't found.", "error");
  return p!;
};

/** Takes an item out of the builder's list (it stays in the price book). */
export async function removeBbqProductAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const p = await productId(f);
  await editList(user.id, (e) => { e.added.delete(p.id); e.removed.add(p.id); });
  await audit(user.id, "setting", "bbq", "remove item", { productId: p.id });
  listBack(`Took "${shortName(p.name)}" out of the builder.`);
}
/** Puts a price book item in the builder's list (or back in, after a remove). */
export async function addBbqProductAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const p = await productId(f);
  await editList(user.id, (e) => { e.removed.delete(p.id); if (!isKitchenProduct(p) || isIslandBase(p.name) || isFirepitKit(p.name)) e.added.add(p.id); });
  await db.product.update({ where: { id: p.id }, data: { active: true } });
  await audit(user.id, "setting", "bbq", "add item", { productId: p.id });
  listBack(`Added "${shortName(p.name)}" to the builder.`);
}
/** A brand new price book item, straight into the builder (named "BBQ Kitchen- …" like the others). */
export async function newBbqProductAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const raw = String(f.get("name") ?? "").trim().slice(0, 150);
  if (!raw) listBack("Give the new item a name.", "error");
  const money = (k: string) => { const n = Number(String(f.get(k) ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
  const file = f.get("photo");
  let img: { imageMime: string; imageData: Buffer } | null = null;
  if (file instanceof File && file.size) {
    if (!file.type.startsWith("image/")) listBack("The photo must be an image (JPG or PNG).", "error");
    if (file.size > 5_000_000) listBack("The photo is over 5 MB. Use a smaller one.", "error");
    img = { imageMime: file.type, imageData: Buffer.from(await file.arrayBuffer()) };
  }
  const name = /^bbq kitchen-/i.test(raw) ? raw : `BBQ Kitchen- ${raw}`;
  const p = await db.product.create({ data: { name, category: "product", price: money("price"), materialCost: money("cost"), description: String(f.get("description") ?? "").trim().slice(0, 2000) || null, ...(img ?? {}) } });
  if (isIslandBase(name) || isFirepitKit(name)) await editList(user.id, (e) => { e.added.add(p.id); });
  await audit(user.id, "product", p.id, "create", { from: "bbq settings" });
  revalidatePath("/settings/price-book");
  listBack(`Added "${shortName(name)}" to the price book and the builder.`);
}
/** Sets an item's type (grill, door…) and width by hand, for names the builder can't read. "auto" goes back to reading the name. */
export async function setBbqItemTypeAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const p = await productId(f);
  const kind = String(f.get("kind") ?? "auto");
  const w = Number(String(f.get("w") ?? "").replace(/[^\d.]/g, ""));
  const h = Number(String(f.get("h") ?? "").replace(/[^\d.]/g, ""));
  const types = parseKindOverrides(await getSetting("bbq.itemTypes"));
  if (kind in KIND_INFO) types[p.id] = { kind: kind as AccessoryKind, ...(w > 0 && w <= 120 ? { w: Math.round(w * 4) / 4 } : {}), ...(h > 0 && h <= 60 ? { h: Math.round(h * 4) / 4 } : {}) };
  else delete types[p.id];
  await setSetting("bbq.itemTypes", JSON.stringify(types), user.id);
  revalidatePath("/settings/bbq");
  await audit(user.id, "setting", "bbq", "item type", { productId: p.id, kind, w });
  listBack(`Saved "${shortName(p.name)}" as ${kind in KIND_INFO ? KIND_INFO[kind as AccessoryKind].label.toLowerCase() : "read from its name"}.`);
}
