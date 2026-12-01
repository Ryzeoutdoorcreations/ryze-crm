"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";

/** Saves one month's ad spend for every lead source. A blank box clears that source's spend for the month. */
export async function saveSpendAction(f: FormData) {
  const session = await requireAccess("reports", "edit");
  const month = String(f.get("month") ?? "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) redirect("/reports/spend?error=Pick+a+month");
  const sources = await db.leadSource.findMany({ select: { id: true } });
  let changed = 0;
  for (const s of sources) {
    if (!f.has(`amount:${s.id}`)) continue;
    const raw = String(f.get(`amount:${s.id}`) ?? "").replace(/[$,\s]/g, "");
    const note = String(f.get(`note:${s.id}`) ?? "").trim() || null;
    const existing = await db.marketingSpend.findUnique({ where: { leadSourceId_month: { leadSourceId: s.id, month } } });
    if (raw === "") {
      if (existing) { await db.marketingSpend.delete({ where: { id: existing.id } }); await audit(session.user.id, "marketingSpend", existing.id, "delete", { month }); changed++; }
      continue;
    }
    const amount = Number(raw);
    if (!isFinite(amount) || amount < 0) redirect(`/reports/spend?month=${month}&error=${encodeURIComponent(`"${raw}" isn't an amount.`)}`);
    const rounded = Math.round(amount * 100) / 100;
    if (existing && Number(existing.amount) === rounded && existing.note === note) continue;
    const row = await db.marketingSpend.upsert({ where: { leadSourceId_month: { leadSourceId: s.id, month } },
      update: { amount: rounded, note, updatedById: session.user.id }, create: { leadSourceId: s.id, month, amount: rounded, note, updatedById: session.user.id } });
    await audit(session.user.id, "marketingSpend", row.id, existing ? "update" : "create", { month, amount: rounded });
    changed++;
  }
  revalidatePath("/reports"); revalidatePath("/reports/spend");
  redirect(`/reports/spend?month=${month}&ok=${encodeURIComponent(changed ? `Saved ${changed} change${changed === 1 ? "" : "s"}.` : "No changes.")}`);
}
