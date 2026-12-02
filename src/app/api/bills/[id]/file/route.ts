/** The photo or PDF of a vendor bill, for people who can see costs. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { billFile, canSeeBills } from "@/lib/vendor-bills";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s || !canSeeBills(s.perms)) return new Response("Not found", { status: 404 });
  const { id } = await params;
  const b = await db.vendorBill.findUnique({ where: { id }, select: { id: true, blob: true, mime: true, fileName: true, job: { select: { customerId: true } } } });
  if (!b) return new Response("Not found", { status: 404 });
  if (b.job) await assertCustomer(s, b.job.customerId);
  const buf = await billFile(b);
  if (!buf) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": b.mime === "text/plain" ? "text/plain; charset=utf-8" : b.mime, "Cache-Control": "private, max-age=604800, immutable", "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `inline; filename="${b.fileName.replace(/[^\w.\- ]/g, "_")}"` } });
}
