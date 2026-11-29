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
