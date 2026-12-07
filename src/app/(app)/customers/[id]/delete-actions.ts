"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer } from "@/lib/scope";
import { canArchiveCustomer, canDeleteCustomer, customerDeleteSummary, deleteBlock, deleteCustomer, setCustomerArchived } from "@/lib/customer-delete";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Delete a customer for good (Owner and Admin), from /customers/<id>/delete. */
export async function deleteCustomerAction(f: FormData) {
  const session = await requireAccess("customers");
  const id = str(f, "customerId");
  const page = `/customers/${id}/delete`;
  const fail = (m: string): never => redirect(`${page}?error=${encodeURIComponent(m)}`);
  if (!canDeleteCustomer(session.user.role.key)) fail("Only owners and admins can delete customers.");
  await assertCustomer(session, id);
  const s = await customerDeleteSummary(id);
  if (!s) redirect("/customers");
  const block = deleteBlock(s!);
  if (block) fail(block);
  if (str(f, "confirm").toLowerCase() !== "delete") fail("Type DELETE in the box to confirm.");
  let done: { name: string } | null = null;
  try { done = await deleteCustomer(id, str(f, "reason"), session.user.id); } catch (e) { fail((e as Error).message); }
  for (const p of ["/customers", "/pipeline", "/new-leads", "/schedule", "/jobs", "/production", "/projects", "/invoices", "/quotes"]) revalidatePath(p, "layout");
  redirect(`/customers?deleted=${encodeURIComponent(done!.name)}`);
}

/** Archive (hide) or unarchive a customer. Nothing is removed. */
export async function archiveCustomerAction(f: FormData) {
  const session = await requireAccess("customers");
  const id = str(f, "customerId");
  const archive = str(f, "archive") === "1";
  const back = `/customers/${id}`;
  if (!canArchiveCustomer(session.user.role.key, session.perms)) redirect(`${back}?qderror=${encodeURIComponent("Only owners, admins and office staff can archive customers.")}`);
  await assertCustomer(session, id);
  await setCustomerArchived(id, archive, session.user.id);
  revalidatePath("/customers", "layout");
  redirect(`${back}?archived=${archive ? "1" : "0"}`);
}
