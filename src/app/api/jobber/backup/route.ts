/** Raw JSON backup of everything pulled from Jobber, exactly as its API returned it. Owners only. ?entity=clients&part=1 (2,000 records per file, gzipped). */
import { gzipSync } from "node:zlib";
import { db } from "@/lib/db";
import { ownerSession } from "@/lib/jobber/access";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
const PART = 2000;

export async function GET(req: Request) {
  const s = await ownerSession();
  if (!s) return new Response("Not found", { status: 404 });
  const sp = new URL(req.url).searchParams;
  const entity = sp.get("entity") ?? "", part = Math.max(1, Number(sp.get("part") ?? 1));
  if (!/^[a-z_]+$/.test(entity)) return new Response("Not found", { status: 404 });
  const rows = await db.jobberRaw.findMany({ where: { entity }, orderBy: { id: "asc" }, skip: (part - 1) * PART, take: PART, select: { data: true } });
  const body = gzipSync(Buffer.from(JSON.stringify({ source: "Jobber GraphQL API", entity, part, exportedAt: new Date().toISOString(), records: rows.map((r) => r.data) })));
  await audit(s.user.id, "jobber", entity, "raw_backup_download", { part }).catch(() => {});
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "application/gzip", "Cache-Control": "no-store",
    "Content-Disposition": `attachment; filename="jobber-${entity}-part${part}.json.gz"` } });
}
