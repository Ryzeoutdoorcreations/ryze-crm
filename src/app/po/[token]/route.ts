import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { poPdf } from "@/lib/po-pdf";

/** The vendor's link to a sent purchase order (no login): the PDF. Drafts aren't shown. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const po = token.length >= 20 ? await db.purchaseOrder.findUnique({ where: { publicToken: token }, select: { id: true, status: true } }) : null;
  if (!po || po.status === "draft") return new NextResponse("This purchase order link isn't active. Please contact Ryze Outdoor Creations.", { status: 404 });
  const file = await poPdf(po.id, { showCost: false, logoUrl: new URL("/ryze-logo.png", req.url).toString() });
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(Buffer.from(file.bytes), { headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex", "Content-Disposition": `inline; filename="${file.filename}"` } });
}
