"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { MARICOPA_CITIES, countMaricopa, parseHomesCsv, pullMaricopa, saveList, type MaricopaFilters } from "@/lib/mailers";
import { canEditMailers } from "./access";

async function editor() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditMailers(s)) redirect("/mailers");
  return s;
}

function filtersFrom(form: FormData): MaricopaFilters {
  const n = (k: string) => { const v = Number(String(form.get(k) ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(v) && v > 0 ? v : undefined; };
  const year = new Date().getFullYear();
  const builtFrom = Math.min(year + 1, Math.max(1990, n("builtFrom") ?? year - 1));
  const cities = form.getAll("city").map(String).filter((c) => MARICOPA_CITIES.includes(c));
  return { builtFrom, cities, minValue: n("minValue"), minLot: n("minLot"), boughtWithinMonths: n("months"), ownerOccupiedOnly: form.get("occupied") === "on" };
}

/** "How many?" before pulling. */
export async function countMaricopaAction(form: FormData): Promise<{ count?: number; error?: string }> {
  await editor();
  try { return { count: await countMaricopa(filtersFrom(form)) }; }
  catch (e) { return { error: e instanceof Error ? e.message : "The county map service didn't answer. Try again in a minute." }; }
}

export async function pullMaricopaAction(form: FormData): Promise<{ error?: string } | void> {
  const s = await editor();
  const f = filtersFrom(form);
  let pulled;
  try { pulled = await pullMaricopa(f); }
  catch (e) { return { error: e instanceof Error ? e.message : "The county map service didn't answer. Try again in a minute." }; }
  if (!pulled.homes.length) return { error: "No homes matched. Try more cities, an earlier year, or a lower home value." };
  const where = f.cities.length ? (f.cities.length > 3 ? `${f.cities.length} cities` : f.cities.join(", ")) : "Maricopa County";
  const name = String(form.get("name") ?? "").trim() || `New builds ${f.builtFrom}+ · ${where}`;
  const list = await saveList({ name, source: "maricopa", filters: { ...f, matched: pulled.matched, looked: pulled.looked }, userId: s.user.id, homes: pulled.homes });
  revalidatePath("/mailers");
  redirect(`/mailers/${list.id}?new=1`);
}

export async function uploadCsvAction(form: FormData): Promise<{ error?: string } | void> {
  const s = await editor();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Pick a CSV file first." };
  if (file.size > 15_000_000) return { error: "That file is over 15 MB. Split it into smaller files." };
  const { homes, skipped, error } = parseHomesCsv(await file.text());
  if (error) return { error };
  if (!homes.length) return { error: "No rows with an address and city or zip." };
  const name = String(form.get("name") ?? "").trim() || file.name.replace(/\.csv$/i, "");
  const list = await saveList({ name, source: "csv", filters: { file: file.name, skipped }, userId: s.user.id, homes: homes.slice(0, 20000) });
  revalidatePath("/mailers");
  redirect(`/mailers/${list.id}?new=1`);
}

/** Leave a home off (or put it back on) the print file. */
export async function toggleHomeAction(homeId: string, excluded: boolean) {
  await editor();
  const h = await db.mailerHome.update({ where: { id: homeId }, data: { excluded }, select: { listId: true } });
  revalidatePath(`/mailers/${h.listId}`);
}

/** Keep only the top N by score (everything else is left off). */
export async function keepTopAction(listId: string, form: FormData) {
  await editor();
  const n = Math.max(0, Math.floor(Number(form.get("top") ?? 0)));
  const homes = await db.mailerHome.findMany({ where: { listId, customerId: null, builderOwned: false }, orderBy: [{ score: "desc" }, { id: "asc" }], select: { id: true } });
  const keep = homes.slice(0, n).map((h) => h.id);
  await db.$transaction([
    db.mailerHome.updateMany({ where: { listId }, data: { excluded: true } }),
    db.mailerHome.updateMany({ where: { id: { in: keep } }, data: { excluded: false } }),
  ]);
  revalidatePath(`/mailers/${listId}`);
  redirect(`/mailers/${listId}`);
}

/** The office records when it went out, how many and the cost, so responses and cost per lead can be counted. */
export async function markMailedAction(listId: string, form: FormData) {
  await editor();
  const d = String(form.get("mailedAt") ?? "");
  const mailedAt = d ? new Date(`${d}T12:00:00-07:00`) : null;
  const pieces = Number(form.get("pieces") ?? 0) || null;
  const cost = Number(String(form.get("cost") ?? "").replace(/[$,\s]/g, "")) || null;
  await db.mailerList.update({ where: { id: listId }, data: { mailedAt: mailedAt && !Number.isNaN(mailedAt.getTime()) ? mailedAt : null, pieces, costPerPiece: cost,
    notes: String(form.get("notes") ?? "").trim() || null } });
  revalidatePath(`/mailers/${listId}`);
  redirect(`/mailers/${listId}?saved=1`);
}

export async function deleteListAction(listId: string) {
  const s = await editor();
  if (!can(s.perms, "marketing", "delete")) redirect(`/mailers/${listId}`);
  await db.mailerList.delete({ where: { id: listId } });
  revalidatePath("/mailers");
  redirect("/mailers");
}
