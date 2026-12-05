/** One table of the CFO data export (Settings > Data export) as a CSV download. Owners only. */
import { getSession } from "@/lib/auth";
import { exportTable, isTableName, toCsv } from "@/lib/data-export";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const maxDuration = 26;

export async function GET(_req: Request, { params }: { params: Promise<{ table: string }> }) {
  const s = await getSession();
  if (!s || s.user.role.key !== "owner") return new Response("Not found", { status: 404 });
  const { table } = await params;
  const name = table.replace(/\.csv$/, "");
  if (!isTableName(name)) return new Response("Not found", { status: 404 });
  const csv = toCsv(await exportTable(name));
  await audit(s.user.id, "DataExport", name, "download").catch(() => {});
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="${name}.csv"` } });
}
