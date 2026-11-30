"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";

export async function saveCarryoverAction(f: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!can(session.perms, "settings") && !can(session.perms, "sales_performance", "approve")) redirect("/leaderboard");
  const rows = await db.salesCarryover.findMany();
  const val = (k: string) => { const v = f.get(k); return v === null ? null : String(v).replace(/[$,\s]/g, ""); };
  let changed = 0;
  for (const r of rows) {
    const rev = val(`revenue:${r.id}`), sales = val(`sales:${r.id}`), sits = val(`sits:${r.id}`);
    const data = {
      revenue: rev !== null && rev !== "" && isFinite(Number(rev)) && Number(rev) >= 0 ? Math.round(Number(rev) * 100) / 100 : Number(r.revenue),
      sales: sales !== null && /^\d+$/.test(sales) ? Number(sales) : r.sales,
      sits: sits !== null && /^\d+$/.test(sits) ? Number(sits) : r.sits,
    };
    if (data.revenue === Number(r.revenue) && data.sales === r.sales && data.sits === r.sits) continue;
    await db.salesCarryover.update({ where: { id: r.id }, data });
    await audit(session.user.id, "salesCarryover", r.id, "update", data);
    changed++;
  }
  revalidatePath("/leaderboard"); revalidatePath("/leaderboard/carryover");
  redirect(`/leaderboard/carryover?ok=${encodeURIComponent(changed ? `Saved ${changed} change${changed === 1 ? "" : "s"}.` : "No changes.")}`);
}
