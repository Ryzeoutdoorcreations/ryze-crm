"use server";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { createJobNumbered, moveProject, productionStage } from "@/lib/sales-flow";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCustomer, customerScope } from "@/lib/scope";

export async function moveJob(jobId: string, stageId: string, reason?: string) {
  const { user } = await requireAccess("production", "edit");
  await moveProject(jobId, stageId, { userId: user.id, reason });
  revalidatePath("/production");
}

/** Client search for "Add repair". */
export async function searchCustomersAction(q: string) {
  const session = await requireAccess("production", "create");
  const term = q.trim();
  if (term.length < 2) return [];
  const rows = await db.customer.findMany({ where: { isTest: false, AND: [customerScope(session)], OR: [
    { displayName: { contains: term, mode: "insensitive" } }, { phone: { contains: term.replace(/\D/g, "") || term } },
    { email: { contains: term, mode: "insensitive" } }, { properties: { some: { street1: { contains: term, mode: "insensitive" } } } }] },
    orderBy: { displayName: "asc" }, take: 10, select: { id: true, displayName: true, billingCity: true, properties: { select: { street1: true, city: true }, take: 1 } } });
  return rows.map((c) => ({ id: c.id, name: c.displayName, where: [c.properties[0]?.street1, c.properties[0]?.city ?? c.billingCity].filter(Boolean).join(", ") }));
}

/** Puts a client in the Repairs column: a new job for the repair, with the description as its first progress note. */
export async function addRepairAction(customerId: string, description: string): Promise<{ id?: string; error?: string }> {
  const session = await requireAccess("production", "create");
  await assertCustomer(session, customerId);
  const desc = description.trim();
  if (!desc) return { error: "Describe the repair." };
  try {
    const [stage, customer] = await Promise.all([productionStage("repairs"),
      db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { properties: { select: { id: true }, orderBy: { isBilling: "desc" }, take: 1 } } })]);
    const title = `Repair: ${desc.split("\n")[0].slice(0, 80)}`;
    const job = await createJobNumbered({ title, customerId, propertyId: customer.properties[0]?.id ?? null, stageId: stage.id, contractValue: 0,
      projectManagerId: session.user.id });
    await db.activity.create({ data: { type: "job_note", body: desc, jobId: job.id, customerId, userId: session.user.id } });
    await db.activity.create({ data: { type: "project_created", body: `Repair #${job.number} added to Repairs`, jobId: job.id, customerId, userId: session.user.id } });
    await audit(session.user.id, "job", job.id, "create_repair", { customerId });
    revalidatePath("/production"); revalidatePath("/jobs"); revalidatePath(`/customers/${customerId}`);
    return { id: job.id };
  } catch (e) {
    return { error: (e as Error).message };
  }
}
