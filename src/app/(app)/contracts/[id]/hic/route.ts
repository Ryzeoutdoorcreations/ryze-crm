/** The signed Home Improvement Contract as a PDF, for staff to upload to GoodLeap. */
import { requireAccess } from "@/lib/auth";
import { ownContract } from "@/lib/scope";
import { hicPdf } from "@/lib/hic-pdf";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireAccess("contracts");
  const { id } = await params;
  await ownContract(session, id);
  const file = await hicPdf(id, { logoUrl: new URL("/ryze-logo.png", req.url).toString() });
  if (!file) return new Response("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  return new Response(Buffer.from(file.bytes), { headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${file.filename}"` } });
}
