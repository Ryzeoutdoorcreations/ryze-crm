/**
 * 📞 Call tapped (Ron + David, 2026-12-10): the phone's dialer opens and this logs a try on the customer's open lead, so the
 * Lead pipeline's "N tries" counts every call. Sent with navigator.sendBeacon, so it still arrives as the dialer takes over.
 */
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { customerScope } from "@/lib/scope";
import { logCallTap } from "@/lib/leads";
import { revalidatePath } from "next/cache";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const s = await getSession();
  if (!s) return Response.json({ ok: false }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { opportunityId?: unknown; customerId?: unknown };
  const opportunityId = typeof b.opportunityId === "string" ? b.opportunityId : null;
  let customerId = typeof b.customerId === "string" ? b.customerId : null;
  if (opportunityId) customerId = (await db.opportunity.findUnique({ where: { id: opportunityId }, select: { customerId: true } }))?.customerId ?? null;
  if (!customerId || !(await db.customer.count({ where: { id: customerId, isTest: false, ...customerScope(s) } }))) return Response.json({ ok: false });
  const counted = await logCallTap({ opportunityId, customerId }, s.user.id);
  // Not a lead (e.g. a Sales pipeline deal or the customer page): still keep the call as evidence for Apex's follow-up
  // check (David 2026-12-20, Apex manual: "verify both events in Sales Pipeline"). One per minute per person and customer.
  if (!counted) {
    const just = await db.activity.findFirst({ where: { customerId, userId: s.user.id, type: "call", occurredAt: { gte: new Date(Date.now() - 60_000) } }, select: { id: true } });
    if (!just) await db.activity.create({ data: { type: "call", body: "📞 Call tapped", customerId, opportunityId, userId: s.user.id } });
  }
  if (counted) { revalidatePath("/new-leads"); revalidatePath("/leads"); revalidatePath("/customers", "layout"); }
  return Response.json({ ok: true, counted });
}
