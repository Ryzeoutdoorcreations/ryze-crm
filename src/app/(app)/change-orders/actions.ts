"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { can } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { emailCustomer, siteUrl } from "@/lib/email";
import { jobAccess } from "@/lib/projects";
import {
  addCustomLine, addProductLine, assertEditable, canEditChangeOrders, canVoidChangeOrders, linkJob, ownChangeOrder, recalcChangeOrder,
  sendChangeOrder, setChangeOrderDone, voidChangeOrder,
} from "@/lib/change-orders";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => Number(str(f, k).replace(/[$,]/g, "")) || 0;
const page = (id: string, q = "") => `/change-orders/${id}${q ? `?${q}` : ""}`;
const msg = (k: "ok" | "error", m: string) => `${k}=${encodeURIComponent(m)}`;

async function editor() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!canEditChangeOrders(s.perms)) throw new Error("Your role can't make change orders.");
  return s;
}

/** Runs a change to one change order and comes back to its page, with the error shown if it fails. */
async function change(f: FormData, run: (id: string, s: Awaited<ReturnType<typeof editor>>) => Promise<string | void>) {
  const s = await editor();
  const id = str(f, "id");
  await ownChangeOrder(s, id);
  let q = "";
  try { q = (await run(id, s)) ?? ""; } catch (e) { q = msg("error", (e as Error).message); }
  revalidatePath(page(id));
  redirect(page(id, q));
}

/** "+ Change order" from the customer page, a job, or the list. Starts a draft linked to the job when one is given (or the customer has just one open). */
export async function createChangeOrderAction(f: FormData) {
  const s = await editor();
  const customerId = str(f, "customerId");
  await assertCustomer(s, customerId);
  const jobs = await db.job.findMany({ where: { customerId, serviceCall: { is: null } }, orderBy: { createdAt: "desc" }, select: { id: true, stage: { select: { isWon: true, isLost: true } } } });
  const given = str(f, "jobId");
  const open = jobs.filter((j) => !j.stage || (!j.stage.isWon && !j.stage.isLost));
  // A jobId field (even empty = "link later") is used as picked; with none, the only open job (or only job) is picked.
  const jobId = f.has("jobId") ? (jobs.some((j) => j.id === given) ? given : null) : open.length === 1 ? open[0].id : jobs.length === 1 ? jobs[0].id : null;
  const co = await db.changeOrder.create({ data: { customerId, jobId, title: str(f, "title") || "Change order", createdById: s.user.id } });
  await audit(s.user.id, "change_order", co.id, "create", { customerId, jobId });
  redirect(page(co.id));
}

export async function addLineAction(f: FormData) {
  await change(f, async (id) => {
    const productId = str(f, "productId");
    if (productId) await addProductLine(id, productId, num(f, "quantity"));
    else await addCustomLine(id, { name: str(f, "name"), quantity: num(f, "quantity"), unit: str(f, "unit"), unitPrice: num(f, "unitPrice"), unitCost: num(f, "unitCost") });
  });
}

export async function updateLineAction(f: FormData) {
  await change(f, async (id, s) => {
    await assertEditable(id);
    const line = await db.changeOrderLine.findFirstOrThrow({ where: { id: str(f, "lineId"), changeOrderId: id } });
    await db.changeOrderLine.update({ where: { id: line.id }, data: {
      name: str(f, "name") || line.name, quantity: num(f, "quantity") || Number(line.quantity), unitPrice: Math.max(0, num(f, "unitPrice")),
      ...(f.has("description") ? { description: str(f, "description") || null } : {}),
      // Costs only for people who see them (same rule as quotes).
      ...(can(s.perms, "quotes", "approve") && f.has("unitCost") ? { unitCost: Math.max(0, num(f, "unitCost")) } : {}) } });
    await recalcChangeOrder(id);
  });
}

export async function deleteLineAction(f: FormData) {
  await change(f, async (id) => {
    await assertEditable(id);
    await db.changeOrderLine.deleteMany({ where: { id: str(f, "lineId"), changeOrderId: id } });
    await recalcChangeOrder(id);
  });
}

/** Title, notes for the customer and crew, and (managers) an amount off. */
export async function saveDetailsAction(f: FormData) {
  await change(f, async (id, s) => {
    await assertEditable(id);
    await db.changeOrder.update({ where: { id }, data: { title: str(f, "title").slice(0, 120) || "Change order", notes: str(f, "notes").slice(0, 4000) || null,
      ...(can(s.perms, "quotes", "approve") && f.has("discount") ? { discount: Math.max(0, num(f, "discount")) } : {}) } });
    await recalcChangeOrder(id);
    return msg("ok", "Saved.");
  });
}

export async function linkJobAction(f: FormData) {
  await change(f, async (id, s) => {
    await linkJob(id, str(f, "jobId") || null, s.user.id);
    return msg("ok", str(f, "jobId") ? "Linked to the job." : "Unlinked from the job.");
  });
}

/** Send: makes the signing link; "email" also emails it to the customer; "present" opens it on this device to sign now. */
export async function sendAction(f: FormData) {
  const s = await editor();
  const id = str(f, "id");
  await ownChangeOrder(s, id);
  const how = str(f, "how");
  let token = "";
  try { token = await sendChangeOrder(id, s.user.id); }
  catch (e) { redirect(page(id, msg("error", (e as Error).message))); }
  if (how === "present") redirect(`/co/${token}?present=1`);
  if (how === "email") {
    const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, select: { number: true, title: true, customerId: true } });
    const r = await emailCustomer({ customerId: co.customerId, userId: s.user.id, subject: `Change order #${co.number} for your Ryze project`,
      paragraphs: ["Here's the change to your project we talked about.", "You can look it over and sign it right from the link below. Once it's signed, we'll add it to your install."],
      button: { label: "View and sign", url: `${siteUrl()}/co/${token}` }, log: `change order #${co.number}` });
    revalidatePath(page(id));
    redirect(page(id, r.sent ? msg("ok", `Emailed to ${r.to}.`) : msg("error", r.reason)));
  }
  revalidatePath(page(id));
  redirect(page(id, msg("ok", "Ready to sign. Copy the link below and text it to the customer, or have them sign on this device.")));
}

/** The customer said no (recorded by the rep or office). It can be changed and sent again. */
export async function declineAction(f: FormData) {
  await change(f, async (id, s) => {
    const co = await db.changeOrder.findUniqueOrThrow({ where: { id } });
    if (!["sent", "viewed", "draft"].includes(co.status)) throw new Error("Only an unsigned change order can be marked declined.");
    await db.changeOrder.update({ where: { id }, data: { status: "declined", declinedAt: new Date(), declineReason: str(f, "reason").slice(0, 500) || null } });
    await db.activity.create({ data: { type: "change_order_declined", body: `Change order #${co.number} declined${str(f, "reason") ? `: ${str(f, "reason")}` : ""}`, customerId: co.customerId, jobId: co.jobId, userId: s.user.id } });
    await audit(s.user.id, "change_order", id, "declined", { reason: str(f, "reason") });
  });
}

export async function voidAction(f: FormData) {
  await change(f, async (id, s) => {
    const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, select: { status: true } });
    if (co.status === "approved" && !canVoidChangeOrders(s.perms)) throw new Error("A manager has to void a signed change order (it comes back off the invoice).");
    await voidChangeOrder(id, str(f, "reason"), s.user.id);
    return msg("ok", "Voided.");
  });
}

/** A draft that was never sent can be deleted outright. */
export async function deleteDraftAction(f: FormData) {
  const s = await editor();
  const id = str(f, "id");
  const { customerId } = await ownChangeOrder(s, id);
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id } });
  if (co.status !== "draft" || co.sentAt) redirect(page(id, msg("error", "Only a draft that was never sent can be deleted. Void it instead.")));
  await db.changeOrder.delete({ where: { id } });
  await audit(s.user.id, "change_order", id, "delete", { number: co.number });
  redirect(`/customers/${customerId}`);
}

/** "Change order work done" on the job page or My jobs: the PM or the job's crew. */
export async function setDoneAction(f: FormData) {
  const s = await getSession();
  if (!s) redirect("/login");
  const id = str(f, "id"), back = str(f, "back") || "/";
  const co = await db.changeOrder.findUniqueOrThrow({ where: { id }, select: { jobId: true } });
  if (!co.jobId || !(await jobAccess(s, co.jobId))) throw new Error("You're not on this job.");
  await setChangeOrderDone(id, f.get("done") === "1", s.user.id);
  revalidatePath(back.split("#")[0]);
  redirect(back.startsWith("/") ? back : "/");
}
