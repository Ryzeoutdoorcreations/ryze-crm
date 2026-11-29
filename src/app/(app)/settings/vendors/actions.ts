"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { normUnit } from "@/lib/purchasing";
import { requireVendorAdmin } from "./access";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const pos = (v: string) => { const n = Number(v.replace(/[$,\s%]/g, "")); return v.trim() !== "" && isFinite(n) && n >= 0 ? n : null; };
const done = (msg: string, ok = true): never => { revalidatePath("/settings/vendors"); redirect(`/settings/vendors?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`); };

export async function saveVendorAction(f: FormData) {
  const session = await requireVendorAdmin();
  const id = str(f, "id"), name = str(f, "name");
  if (!name) done("Enter the vendor's name.", false);
  const data = { name, contactName: str(f, "contactName") || null, email: str(f, "email") || null, phone: str(f, "phone") || null,
    supplies: str(f, "supplies") || null, notes: str(f, "notes") || null, active: id ? f.get("active") === "on" : true };
  if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) done(`"${data.email}" doesn't look like an email address.`, false);
  try {
    const v = id ? await db.vendor.update({ where: { id }, data }) : await db.vendor.create({ data });
    await audit(session.user.id, "vendor", v.id, id ? "update" : "create", data);
  } catch (e) {
    done((e as { code?: string }).code === "P2002" ? `There's already a vendor called ${name}.` : (e as Error).message, false);
  }
  done(`${name} saved.`);
}

export async function saveMaterialAction(f: FormData) {
  const session = await requireVendorAdmin();
  const id = str(f, "id"), name = str(f, "name");
  const amount = pos(str(f, "amount")), perQty = pos(str(f, "perQty")), waste = pos(str(f, "wastePercent") || "0"), cost = pos(str(f, "unitCost") || "0");
  if (!name) done("Enter the material's name.", false);
  if (!str(f, "matchText")) done(`Say which work order items need ${name} (e.g. turf, paver).`, false);
  if (!amount || !perQty) done(`Enter how much ${name} for how many sq ft.`, false);
  const rounding = ["up", "down", "nearest"].includes(str(f, "rounding")) ? str(f, "rounding") : "up";
  const data = { name, matchText: str(f, "matchText"), amount: amount!, orderUnit: str(f, "orderUnit") || "ea", perQty: perQty!,
    perUnit: normUnit(str(f, "perUnit") || "sq ft"), wastePercent: waste ?? 0, unitCost: cost ?? 0, rounding,
    variants: str(f, "variants") || null, vendorId: str(f, "vendorId") || null, active: id ? f.get("active") === "on" : true };
  const m = id ? await db.baseMaterial.update({ where: { id }, data }) : await db.baseMaterial.create({ data: { ...data, order: await db.baseMaterial.count() } });
  await audit(session.user.id, "base_material", m.id, id ? "update" : "create", data);
  done(`${name} saved.`);
}

export async function removeMaterialAction(f: FormData) {
  const session = await requireVendorAdmin();
  const id = str(f, "id");
  const m = await db.baseMaterial.delete({ where: { id } });
  await audit(session.user.id, "base_material", id, "delete", { name: m.name });
  done(`${m.name} removed.`);
}

/** Settings > Vendors & materials > Products: saves the vendor picked for each product (and "whole section" picks). */
export async function saveProductVendorsAction(f: FormData) {
  const session = await requireVendorAdmin();
  const back = str(f, "back") || "/settings/vendors/products";
  const vendorIds = new Set((await db.vendor.findMany({ select: { id: true } })).map((v) => v.id));
  // Each choice: "off" = don't order, "" = ordered with the vendor picked automatically, or a vendor id.
  type Pick = { onPo: boolean; vendorId: string | null };
  const read = (v: string): Pick => (v === "off" ? { onPo: false, vendorId: null } : { onPo: true, vendorId: v && vendorIds.has(v) ? v : null });
  const changes = new Map<string, Pick>();
  for (const [k, v] of f.entries()) if (k.startsWith("v_")) changes.set(k.slice(2), read(String(v)));
  // A section pick ("All Turf → TurfHub") wins over the rows under it.
  const sections = [...f.entries()].filter(([k, v]) => k.startsWith("s_") && String(v)).map(([k, v]) => ({ section: k.slice(2), pick: read(String(v) === "none" ? "" : String(v)) }));
  if (sections.length) {
    const rows = await db.product.findMany({ where: { id: { in: [...changes.keys()] } }, select: { id: true, section: true } });
    for (const r of rows) { const s = sections.find((x) => x.section === (r.section ?? "")); if (s) changes.set(r.id, s.pick); }
  }
  const current = await db.product.findMany({ where: { id: { in: [...changes.keys()] } }, select: { id: true, vendorId: true, onPo: true } });
  const todo = current.filter((p) => { const c = changes.get(p.id)!; return c.onPo !== p.onPo || (c.vendorId ?? null) !== (p.vendorId ?? null); });
  await db.$transaction(todo.map((p) => db.product.update({ where: { id: p.id }, data: changes.get(p.id)! })));
  await audit(session.user.id, "product", "vendors", "set_vendors", { changed: todo.length });
  revalidatePath("/settings/vendors"); revalidatePath("/settings/vendors/products"); revalidatePath("/settings/price-book");
  redirect(`${back}${back.includes("?") ? "&" : "?"}ok=${encodeURIComponent(todo.length ? `Saved ${todo.length} product${todo.length === 1 ? "" : "s"}.` : "No changes.")}`);
}
