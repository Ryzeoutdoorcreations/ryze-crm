/** One table of the Owner's backup, as a CSV download. Owners only. */
import { getSession } from "@/lib/auth";
import { backupCsv } from "@/lib/backup";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ table: string }> }) {
  const s = await getSession();
  if (!s || s.user.role.key !== "owner") return new Response("Not found", { status: 404 });
  const { table } = await params;
  const stream = backupCsv(table);
  if (!stream) return new Response("Not found", { status: 404 });
  await audit(s.user.id, "Backup", table, "download").catch(() => {});
  const day = new Date().toISOString().slice(0, 10);
  return new Response(stream, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="ryzeos-${table}-${day}.csv"` } });
}
