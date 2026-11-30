"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { lineKey } from "@/lib/install-rates";
import { requireCrewAdmin } from "../access";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return isFinite(n) && n >= 0 && v.trim() !== "" ? Math.round(n * 100) / 100 : null; };
const done = (msg: string, ok = true, to = "/settings/crews/rates"): never => {
  revalidatePath("/settings/crews/rates"); revalidatePath("/settings/crews/rates/links"); revalidatePath("/payouts");
  redirect(`${to}?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`);
};

/** One row's fields from the form (shared by add and save). */
function rowData(f: FormData) {
  const name = str(f, "name"), rate = money(str(f, "rate"));
  if (!name) done("Give the service a name.", false);
  if (rate === null) done(`Enter the in-valley rate for ${name}.`, false);
  return {
    name, service: str(f, "service") || name.replace(/ \([^)]*sq ft\)$/, ""), matches: str(f, "matches"), unit: str(f, "unit") || "ea",
    minQty: money(str(f, "minQty")), maxQty: money(str(f, "maxQty")), rate: rate!, rateOutOfTown: money(str(f, "rateOutOfTown")),
  };
}

export async function addRateAction(f: FormData) {
  const session = await requireCrewAdmin();
  const sheetId = str(f, "sheetId");
  const data = rowData(f);
  const last = await db.installRate.aggregate({ where: { sheetId }, _max: { order: true } });
  const r = await db.installRate.create({ data: { sheetId, ...data, order: (last._max.order ?? 0) + 1 } });
  await audit(session.user.id, "installRate", r.id, "create", data);
  done(`${data.name} added.`);
}

export async function saveRateAction(f: FormData) {
  const session = await requireCrewAdmin();
  const data = rowData(f);
  const r = await db.installRate.update({ where: { id: str(f, "id") }, data });
  await audit(session.user.id, "installRate", r.id, "update", data);
  done(`${r.name} saved.`);
}

export async function removeRateAction(f: FormData) {
  const session = await requireCrewAdmin();
  const r = await db.installRate.delete({ where: { id: str(f, "id") } });
  await audit(session.user.id, "installRate", r.id, "delete", { name: r.name });
  done(`${r.name} removed.`);
}

export async function saveSheetAction(f: FormData) {
  const session = await requireCrewAdmin();
  const name = str(f, "name");
  if (!name) done("The sheet needs a name.", false);
  const data = { name, outOfTownCities: str(f, "outOfTownCities") };
  try { await db.rateSheet.update({ where: { id: str(f, "id") }, data }); }
  catch { done("Another sheet already has that name.", false); }
  await audit(session.user.id, "rateSheet", str(f, "id"), "update", data);
  done(`${name} saved.`);
}

/** Link quote items (price book items and line names reps use) to a rate sheet service. Empty = automatic (keywords). */
export async function saveLinksAction(f: FormData) {
  const session = await requireCrewAdmin();
  let changed = 0;
  for (const [k, v] of f.entries()) {
    const service = String(v).trim();
    const productId = k.startsWith("p:") ? k.slice(2) : null, lineName = k.startsWith("n:") ? lineKey(k.slice(2)) : null;
    if (!productId && !lineName) continue;
    const where = productId ? { productId } : { lineName: lineName! };
    const existing = await db.serviceLink.findUnique({ where });
    if (!service) { if (existing) { await db.serviceLink.delete({ where }); changed++; } continue; }
    if (existing?.service === service) continue;
    await db.serviceLink.upsert({ where, update: { service }, create: { ...where, service } });
    changed++;
  }
  await audit(session.user.id, "serviceLink", "bulk", "update", { changed });
  done(changed ? `${changed} link${changed === 1 ? "" : "s"} saved.` : "No changes.", true, "/settings/crews/rates/links");
}
