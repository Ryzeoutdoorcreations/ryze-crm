/** Upload a vendor bill (photo or PDF) to a job. The browser then calls /api/bills/<id>/read to have it read. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { assertCustomer } from "@/lib/scope";
import { BILL_MIMES, MAX_BILL_BYTES, canManageBills, saveBillFile } from "@/lib/vendor-bills";

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canManageBills(s.perms)) return Response.json({ error: "Your login can't add vendor bills." }, { status: 403 });
  const f = await req.formData();
  const jobId = String(f.get("jobId") ?? "");
  const job = await db.job.findUnique({ where: { id: jobId }, select: { id: true, customerId: true } });
  if (!job) return Response.json({ error: "Job not found." }, { status: 404 });
  await assertCustomer(s, job.customerId);
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return Response.json({ error: "Pick a photo or PDF of the bill." }, { status: 400 });
  if (!(BILL_MIMES as readonly string[]).includes(file.type)) return Response.json({ error: "Use a photo (JPEG or PNG) or a PDF." }, { status: 400 });
  if (file.size > MAX_BILL_BYTES) return Response.json({ error: "That file is over 5 MB. Take a photo of the bill instead, or save the PDF smaller." }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const bill = await db.vendorBill.create({ data: { jobId, fileName: (file.name || "bill").slice(0, 200), mime: file.type, sizeBytes: file.size, uploadedById: s.user.id }, select: { id: true } });
  const where = await saveBillFile(bill.id, buf);
  await db.vendorBill.update({ where: { id: bill.id }, data: where });
  await audit(s.user.id, "job", jobId, "vendor_bill_add", { id: bill.id });
  return Response.json({ id: bill.id });
}
