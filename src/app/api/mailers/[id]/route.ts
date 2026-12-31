/** A mailer list's print file (homes left on the list, best score first) as a CSV for Lob/PostGrid/a printer. */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { printCsv } from "@/lib/mailers";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || !can(s.perms, "marketing")) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const list = await db.mailerList.findUnique({ where: { id }, select: { name: true, code: true } });
  if (!list) return new Response("Not found", { status: 404 });
  const homes = await db.mailerHome.findMany({ where: { listId: id, excluded: false }, orderBy: [{ score: "desc" }, { id: "asc" }],
    select: { ownerName: true, street: true, city: true, state: true, zip: true, score: true } });
  const file = `${list.name.replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "mailer"}.csv`;
  return new Response(printCsv(homes, list.code), { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="${file}"` } });
}
