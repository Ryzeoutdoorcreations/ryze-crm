"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { PricingUnit } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { importArcsiteProducts } from "@/lib/arcsite";

/** The price book is edited by anyone with Settings access or who can approve quotes (managers). */
export async function requirePriceBookAdmin() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, "settings") && !can(session.perms, "quotes", "approve")) redirect("/");
  return session;
}

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const n = (f: FormData, k: string) => Number(s(f, k).replace(/[$,]/g, "")) || 0;
const UNITS = ["EACH", "SQFT", "LINFT", "HOUR"];
const back = (msg: string, kind: "ok" | "error" = "ok", q = ""): never => redirect(`/settings/price-book?${kind}=${encodeURIComponent(msg)}${q}`);

async function photo(f: FormData) {
  const file = f.get("photo");
  if (!(file instanceof File) || !file.size) return null;
  if (!file.type.startsWith("image/")) throw new Error("The photo must be an image (JPG or PNG).");
  if (file.size > 5_000_000) throw new Error("The photo is over 5 MB. Use a smaller one.");
  return { imageMime: file.type, imageData: Buffer.from(await file.arrayBuffer()) };
}

function fields(f: FormData) {
  const unit = UNITS.includes(s(f, "unit")) ? (s(f, "unit") as PricingUnit) : "EACH";
  return { name: s(f, "name").slice(0, 200), description: s(f, "description").slice(0, 2000) || null, category: s(f, "category") === "service" ? "service" : "product", unit,
    price: n(f, "price"), materialCost: n(f, "materialCost"), laborCost: n(f, "laborCost"), sku: s(f, "sku") || null,
    section: s(f, "section").slice(0, 60) || null, choiceGroup: s(f, "choiceGroup").slice(0, 60) || null, active: f.get("active") !== null ? f.get("active") === "on" : true };
}

export async function saveProductAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const id = s(f, "id");
  let msg = "";
  try {
    const data = fields(f);
    if (!data.name) throw new Error("Give the item a name.");
    const img = f.get("removePhoto") === "on" ? { imageMime: null, imageData: null } : await photo(f);
    const p = id ? await db.product.update({ where: { id }, data: { ...data, ...(img ?? {}) } }) : await db.product.create({ data: { ...data, ...(img ?? {}) } });
    await audit(user.id, "product", p.id, id ? "update" : "create", { name: p.name, price: data.price });
    msg = `Saved ${p.name}.`;
  } catch (e) { back((e as Error).message, "error"); }
  revalidatePath("/settings/price-book");
  back(msg, "ok", f.get("q") ? `&q=${encodeURIComponent(s(f, "q"))}` : "");
}

export async function importArcsiteAction() {
  const { user } = await requirePriceBookAdmin();
  let msg = "";
  try {
    const r = await importArcsiteProducts();
    await audit(user.id, "product", "arcsite", "import", r);
    msg = `ArcSite: ${r.matched} matched to existing items, ${r.created} added (inactive until you give them a price), ${r.skipped} without a SKU skipped.`;
  } catch (e) { back((e as Error).message, "error"); }
  back(msg);
}

/** Deletes a price book item. Quotes that used it keep their lines (name, price, description); only the link to the item is cleared. */
export async function deleteProductAction(f: FormData) {
  const { user, perms } = await requirePriceBookAdmin();
  if (!can(perms, "settings", "delete") && !can(perms, "quotes", "delete")) back("Your role can't delete price book items.", "error");
  const id = s(f, "id");
  const p = await db.product.findUnique({ where: { id }, select: { name: true } });
  if (!p) back("That item was already deleted.", "error");
  await db.$transaction([db.quoteLineItem.updateMany({ where: { productId: id }, data: { productId: null } }), db.product.delete({ where: { id } })]);
  await audit(user.id, "product", id, "delete", { name: p!.name });
  revalidatePath("/settings/price-book");
  back(`Deleted ${p!.name}.`, "ok", f.get("q") ? `&q=${encodeURIComponent(s(f, "q"))}` : "");
}
