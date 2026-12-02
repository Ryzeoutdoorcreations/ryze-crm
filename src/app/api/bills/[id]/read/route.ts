/** Read (or read again) a vendor bill with Claude. Takes up to ~25 seconds. */
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { canManageBills, readBill } from "@/lib/vendor-bills";

export const maxDuration = 26;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s) return Response.json({ error: "Please sign in again." }, { status: 401 });
  if (!canManageBills(s.perms)) return Response.json({ error: "Your login can't read vendor bills." }, { status: 403 });
  const { id } = await params;
  const bill = await db.vendorBill.findUnique({ where: { id }, select: { status: true, job: { select: { customerId: true } } } });
  if (!bill) return Response.json({ error: "Bill not found." }, { status: 404 });
  if (bill.job) await assertCustomer(s, bill.job.customerId);
  if (bill.status === "approved") return Response.json({ error: "This bill is approved. Tap Change it first to read it again." }, { status: 400 });
  await db.vendorBill.update({ where: { id }, data: { status: "reading", readNote: null } });
  const r = await readBill(id, s.user.id);
  return Response.json(r);
}
