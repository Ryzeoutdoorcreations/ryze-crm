import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { assertCustomer } from "@/lib/scope";
import { poPdf } from "@/lib/po-pdf";

/** The PO as a PDF for the PM (?download=1 saves it as a file). No prices: the vendor sets those. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session || !can(session.perms, "purchasing")) return new NextResponse("Not allowed", { status: 403 });
  const { id } = await params;
  const po = await db.purchaseOrder.findUnique({ where: { id }, select: { job: { select: { customerId: true } }, pergolaInstall: { select: { customerId: true } } } });
  if (!po) return new NextResponse("Not found", { status: 404 });
  await assertCustomer(session, po.job?.customerId ?? po.pergolaInstall?.customerId);
  const file = await poPdf(id, { showCost: false, logoUrl: new URL("/ryze-logo.png", req.url).toString() });
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(Buffer.from(file.bytes), { headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store",
    "Content-Disposition": `${req.nextUrl.searchParams.get("download") ? "attachment" : "inline"}; filename="${file.filename}"` } });
}
