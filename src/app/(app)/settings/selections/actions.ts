"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { requirePriceBookAdmin } from "../price-book/actions";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (msg: string, kind: "ok" | "error" = "ok", anchor = ""): never => redirect(`/settings/selections?${kind}=${encodeURIComponent(msg)}${anchor ? `&g=${anchor.slice(2)}#${anchor}` : ""}`);
const MAX = 5_000_000;

async function image(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || !file.size) return null;
  if (!file.type.startsWith("image/")) throw new Error(`${file.name} isn't an image (use JPG or PNG).`);
  if (file.size > MAX) throw new Error(`${file.name} is over 5 MB. Use a smaller photo.`);
  return { imageMime: file.type, imageData: Buffer.from(await file.arrayBuffer()) };
}
/** "toscana_paver-2.jpg" -> "Toscana Paver 2" */
const nameFromFile = (n: string) => n.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 80);

export async function saveGroupAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const id = s(f, "id"), name = s(f, "name").slice(0, 60);
  if (!name) back("Give the group a name, like Paver color.", "error");
  try {
    const g = id ? await db.selectionGroup.update({ where: { id }, data: { name } })
      : await db.selectionGroup.create({ data: { name, order: await db.selectionGroup.count() } });
    await audit(user.id, "selection_group", g.id, id ? "rename" : "create", { name });
    revalidatePath("/settings/selections");
    back(id ? `Renamed to ${name}.` : `Added ${name}. Now add its swatches.`, "ok", `g-${g.id}`);
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") back(`There's already a group called ${name}.`, "error");
    throw e;
  }
}

export async function deleteGroupAction(f: FormData) {
  const { user, perms } = await requirePriceBookAdmin();
  if (!can(perms, "settings", "delete") && !can(perms, "quotes", "delete")) back("Your role can't delete.", "error");
  const g = await db.selectionGroup.delete({ where: { id: s(f, "id") } });
  await audit(user.id, "selection_group", g.id, "delete", { name: g.name });
  revalidatePath("/settings/selections");
  back(`Deleted ${g.name}.`);
}

/** Adds one swatch, or several at once from multiple photos (names come from the file names). */
export async function addOptionsAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const groupId = s(f, "groupId");
  const files = f.getAll("photos").filter((x): x is File => x instanceof File && x.size > 0);
  const name = s(f, "name").slice(0, 80);
  const diff = Number(s(f, "unitPriceDiff").replace(/[$,]/g, "")) || 0;
  let n = 0;
  try {
    let order = await db.selectionOption.count({ where: { groupId } });
    if (files.length > 1 || (files.length === 1 && !name)) {
      if (files.length > 40) throw new Error("Upload up to 40 photos at a time.");
      for (const file of files) {
        await db.selectionOption.create({ data: { groupId, name: nameFromFile(file.name) || "Swatch", unitPriceDiff: diff, order: order++, ...(await image(file)) } });
        n++;
      }
    } else {
      if (!name) throw new Error("Give the swatch a name, or choose photos to add several at once.");
      await db.selectionOption.create({ data: { groupId, name, description: s(f, "description").slice(0, 300) || null, unitPriceDiff: diff, order, ...((await image(files[0] ?? null)) ?? {}) } });
      n = 1;
    }
  } catch (e) { back((e as Error).message, "error", `g-${groupId}`); }
  await audit(user.id, "selection_group", groupId, "add_options", { count: n });
  revalidatePath("/settings/selections");
  back(`Added ${n} swatch${n === 1 ? "" : "es"}.`, "ok", `g-${groupId}`);
}

export async function saveOptionAction(f: FormData) {
  await requirePriceBookAdmin();
  const id = s(f, "id");
  let groupId = "";
  try {
    const img = f.get("removePhoto") === "on" ? { imageMime: null, imageData: null } : await image(f.get("photo"));
    const o = await db.selectionOption.update({ where: { id }, data: { name: s(f, "name").slice(0, 80) || "Swatch", description: s(f, "description").slice(0, 300) || null,
      unitPriceDiff: Number(s(f, "unitPriceDiff").replace(/[$,]/g, "")) || 0, active: f.get("active") === "on", ...(img ?? {}) } });
    groupId = o.groupId;
  } catch (e) { back((e as Error).message, "error"); }
  revalidatePath("/settings/selections");
  back("Saved.", "ok", `g-${groupId}`);
}

export async function deleteOptionAction(f: FormData) {
  await requirePriceBookAdmin();
  const o = await db.selectionOption.delete({ where: { id: s(f, "id") } });
  revalidatePath("/settings/selections");
  back(`Deleted ${o.name}. Quotes that had it picked now show it as not chosen.`, "ok", `g-${o.groupId}`);
}

/** Offers a group with every price book item in the chosen sections (e.g. all "Pavers" items get "Paver color"). */
export async function linkSectionAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const groupId = s(f, "groupId"), section = s(f, "section");
  if (!section) back("Pick a price book section.", "error", `g-${groupId}`);
  const items = await db.product.findMany({ where: { section }, select: { id: true } });
  await db.selectionGroup.update({ where: { id: groupId }, data: { products: { connect: items.map((p) => ({ id: p.id })) } } });
  await audit(user.id, "selection_group", groupId, "link_section", { section, count: items.length });
  revalidatePath("/settings/selections");
  back(`Linked to ${items.length} item${items.length === 1 ? "" : "s"} in ${section}.`, "ok", `g-${groupId}`);
}

/** Offers the group with exactly the ticked price book items. */
export async function setLinkedProductsAction(f: FormData) {
  const { user } = await requirePriceBookAdmin();
  const groupId = s(f, "groupId");
  const ids = [...new Set(f.getAll("productId").map(String).filter(Boolean))];
  await db.selectionGroup.update({ where: { id: groupId }, data: { products: { set: ids.map((id) => ({ id })) } } });
  await audit(user.id, "selection_group", groupId, "set_products", { count: ids.length });
  revalidatePath("/settings/selections");
  back(`Linked to ${ids.length} item${ids.length === 1 ? "" : "s"}.`, "ok", `g-${groupId}`);
}

export async function unlinkProductAction(f: FormData) {
  await requirePriceBookAdmin();
  const groupId = s(f, "groupId");
  await db.selectionGroup.update({ where: { id: groupId }, data: { products: { disconnect: { id: s(f, "productId") } } } });
  revalidatePath("/settings/selections");
  back("Unlinked.", "ok", `g-${groupId}`);
}
