"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { requireCrewAdmin } from "../access";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const money = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return isFinite(n) && n >= 0 && v.trim() !== "" ? Math.round(n * 100) / 100 : null; };
const done = (msg: string, ok = true): never => { revalidatePath("/settings/crews/rates"); revalidatePath("/payouts"); redirect(`/settings/crews/rates?${ok ? "ok" : "error"}=${encodeURIComponent(msg)}`); };

export async function addRatesAction(f: FormData) {
  const session = await requireCrewAdmin();
  const sheetId = str(f, "sheetId");
  const rows: { name: string; rate: number; unit: string }[] = [];
  const bad: string[] = [];
  if (str(f, "name")) {
    const rate = money(str(f, "rate"));
    if (rate === null) done("Enter the rate.", false);
    rows.push({ name: str(f, "name"), rate: rate!, unit: str(f, "unit") || "ea" });
  }
  for (const line of str(f, "bulk").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const [name, rate, unit] = line.split(/\t|\|/).map((x) => x.trim());
    const r = money(rate ?? "");
    if (!name || r === null) { bad.push(line); continue; }
    rows.push({ name, rate: r, unit: unit || "ea" });
  }
  if (!rows.length) done(bad.length ? `Couldn't read: ${bad.join("; ")}` : "Enter an item and a rate.", false);
  const products = await db.product.findMany({ where: { name: { in: rows.map((r) => r.name), mode: "insensitive" } }, select: { id: true, name: true } });
  for (const r of rows) {
    const productId = products.find((p) => p.name.toLowerCase() === r.name.toLowerCase())?.id ?? null;
    await db.installRate.upsert({ where: { sheetId_name: { sheetId, name: r.name } }, update: { rate: r.rate, unit: r.unit, productId }, create: { sheetId, ...r, productId } });
  }
  await audit(session.user.id, "rateSheet", sheetId, "update", { added: rows.length });
  done(`${rows.length} rate${rows.length === 1 ? "" : "s"} saved.${bad.length ? ` Couldn't read: ${bad.join("; ")}` : ""}`);
}

export async function saveRateAction(f: FormData) {
  const session = await requireCrewAdmin();
  const rate = money(str(f, "rate"));
  if (rate === null) done("Enter the rate.", false);
  const r = await db.installRate.update({ where: { id: str(f, "id") }, data: { rate: rate!, unit: str(f, "unit") || "ea" } });
  await audit(session.user.id, "installRate", r.id, "update", { rate, unit: r.unit });
  done(`${r.name} saved.`);
}

export async function removeRateAction(f: FormData) {
  const session = await requireCrewAdmin();
  const r = await db.installRate.delete({ where: { id: str(f, "id") } });
  await audit(session.user.id, "installRate", r.id, "delete", { name: r.name });
  done(`${r.name} removed.`);
}

export async function renameSheetAction(f: FormData) {
  const session = await requireCrewAdmin();
  const name = str(f, "name");
  if (!name) done("The sheet needs a name.", false);
  try { await db.rateSheet.update({ where: { id: str(f, "id") }, data: { name } }); }
  catch { done("Another sheet already has that name.", false); }
  await audit(session.user.id, "rateSheet", str(f, "id"), "update", { name });
  done("Sheet renamed.");
}
