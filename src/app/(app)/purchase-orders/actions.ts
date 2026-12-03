"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { assertCustomer, ownJob } from "@/lib/scope";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { moveProject, productionStage } from "@/lib/sales-flow";
import { allOrdered, buildPurchaseOrders, normUnit, poEmail, poToken } from "@/lib/purchasing";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (v: string) => { const n = Number(v.replace(/[$,\s]/g, "")); return Number.isFinite(n) ? n : NaN; };
const msg = (path: string, key: "ok" | "error", text: string) => `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(text)}`;
const site = () => process.env.URL ?? "https://ryzecrm.netlify.app";

function refresh(jobId: string | null, poId?: string) {
  if (jobId) revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/purchase-orders"); revalidatePath("/production"); revalidatePath("/projects"); revalidatePath("/pergolas");
  if (poId) revalidatePath(`/purchase-orders/${poId}`);
}

/** A pergola PO drafted at signing has no job until the deal is won; its customer comes from the pergola install then. */
async function loadPo(id: string) {
  const po = await db.purchaseOrder.findUniqueOrThrow({ where: { id }, select: { id: true, jobId: true, status: true, number: true, pergolaInstallId: true,
    job: { select: { customerId: true } }, pergolaInstall: { select: { customerId: true } } } });
  return { ...po, customerId: po.job?.customerId ?? po.pergolaInstall?.customerId ?? null };
}
/** Same check as ownJob, for a PO with or without a job. */
async function ownPo(session: Parameters<typeof ownJob>[0], po: { jobId: string | null; customerId: string | null }) {
  if (po.jobId) return ownJob(session, po.jobId);
  return assertCustomer(session, po.customerId);
}
/** Where to go back to after a PO: its job, else its pergola install. */
const poHome = (po: { jobId: string | null; pergolaInstallId: string | null }) =>
  po.jobId ? `/jobs/${po.jobId}` : po.pergolaInstallId ? `/pergolas/${po.pergolaInstallId}` : "/purchase-orders";

/** "Build purchase orders" on the job page: drafts one PO per vendor from the work order and base-material recipes. */
export async function buildPosAction(f: FormData) {
  const session = await requireAccess("purchasing", "create");
  const jobId = str(f, "jobId");
  await ownJob(session, jobId);
  const back = `/jobs/${jobId}`;
  let n = 0;
  try {
    n = await buildPurchaseOrders(jobId, session.user.id);
    await audit(session.user.id, "job", jobId, "build_purchase_orders", { drafts: n });
  } catch (e) {
    redirect(msg(back, "error", (e as Error).message) + "#purchase-orders");
  }
  refresh(jobId);
  redirect(msg(back, n ? "ok" : "error", n ? `${n} draft purchase order${n === 1 ? "" : "s"} ready. Check the quantities, then send each one.`
    : "Nothing to order: no work order item is switched to \"Order on purchase orders\" in the price book (Settings > Vendors & materials), and no base material applies. Or add a blank PO.") + "#purchase-orders");
}

/** A blank PO for the job (for anything the automatic build didn't cover). */
export async function newPoAction(f: FormData) {
  const session = await requireAccess("purchasing", "create");
  const jobId = str(f, "jobId");
  await ownJob(session, jobId);
  const job = await db.job.findUniqueOrThrow({ where: { id: jobId }, select: { startAt: true, customer: { select: { displayName: true } },
    property: { select: { street1: true, city: true, state: true, zip: true } } } });
  const p = job.property;
  const po = await db.purchaseOrder.create({ data: { jobId, vendorId: str(f, "vendorId") || null, createdById: session.user.id,
    neededBy: job.startAt ? new Date(job.startAt.getTime() - 86_400_000) : null,
    deliverTo: [job.customer.displayName, p ? [p.street1, [p.city, p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : ""].filter(Boolean).join(" · ") } });
  await audit(session.user.id, "purchase_order", po.id, "create", { jobId });
  refresh(jobId);
  redirect(`/purchase-orders/${po.id}`);
}

/** Saves the PO page: vendor, date, delivery, notes, every line (edit or remove) and one new line. */
export async function savePoAction(f: FormData) {
  const session = await requireAccess("purchasing", "edit");
  const id = str(f, "id");
  const po = await loadPo(id);
  await ownPo(session, po);
  const back = `/purchase-orders/${id}`;
  try {
    if (["received", "will_call", "cancelled"].includes(po.status)) throw new Error("This PO is closed. Reopen it to change it.");
    const lines = await db.purchaseOrderLine.findMany({ where: { poId: id }, orderBy: { order: "asc" } });
    const ops = [];
    for (const l of lines) {
      if (f.get(`remove_${l.id}`)) { ops.push(db.purchaseOrderLine.delete({ where: { id: l.id } })); continue; }
      const qty = num(str(f, `qty_${l.id}`)), cost = num(str(f, `cost_${l.id}`) || "0");
      const name = str(f, `name_${l.id}`);
      if (!name) throw new Error("Every line needs a name.");
      if (!(qty >= 0) || !(cost >= 0)) throw new Error(`Check the quantity and cost on "${name}".`);
      ops.push(db.purchaseOrderLine.update({ where: { id: l.id }, data: { name, quantity: qty, unit: normUnit(str(f, `unit_${l.id}`) || l.unit),
        unitCost: f.has(`cost_${l.id}`) ? cost : l.unitCost, note: f.has(`note_${l.id}`) ? str(f, `note_${l.id}`) || null : l.note } }));
    }
    // New line: typed, or picked from the work order (value "name|qty|unit").
    const pick = str(f, "fromWork");
    const [pName, pQty, pUnit] = pick ? pick.split("|") : [];
    const newName = str(f, "newName") || pName || "";
    if (newName) {
      const qty = num(str(f, "newQty") || pQty || "");
      if (!(qty > 0)) throw new Error(`Enter how many "${newName}" to order.`);
      ops.push(db.purchaseOrderLine.create({ data: { poId: id, name: newName, quantity: qty, unit: normUnit(str(f, "newUnit") || pUnit || "ea"),
        unitCost: num(str(f, "newCost") || "0") || 0, source: pick ? "product" : "manual", order: lines.length } }));
    }
    const neededBy = str(f, "neededBy");
    ops.push(db.purchaseOrder.update({ where: { id }, data: { vendorId: str(f, "vendorId") || null,
      neededBy: neededBy ? new Date(`${neededBy}T07:00:00-07:00`) : null, deliverTo: str(f, "deliverTo") || null, notes: str(f, "notes") || null } }));
    await db.$transaction(ops);
    await audit(session.user.id, "purchase_order", id, "update");
  } catch (e) {
    redirect(msg(back, "error", (e as Error).message));
  }
  refresh(po.jobId, id);
  redirect(msg(back, "ok", "Saved."));
}

/**
 * "Send to vendor": marks the PO sent and returns the email for the iPad's Mail app. When every PO on the job has
 * been sent, the job moves from Materials Pending to Materials ordered.
 */
export async function sendPoAction(id: string): Promise<{ mailto?: string; error?: string; moved?: boolean }> {
  const session = await requireAccess("purchasing", "edit");
  const po0 = await loadPo(id);
  await ownPo(session, po0);
  const po = await db.purchaseOrder.findUniqueOrThrow({ where: { id }, include: { vendor: true, job: { select: { number: true, stage: { select: { key: true } } } },
    lines: { orderBy: { order: "asc" } } } });
  if (!po.vendorId) return { error: "Pick the vendor first, then Save." };
  if (!po.lines.length) return { error: "This PO has no items." };
  if (po.status === "cancelled") return { error: "This PO is cancelled." };
  const token = await poToken(id);
  const moved = await markSent(po, session.user.id);
  refresh(po.jobId, id);
  const { subject, body } = poEmail(po, `${site()}/po/${token}`);
  const to = po.vendor!.email ?? "";
  return { mailto: `mailto:${to.replace(/[^\w.+@-]/g, "")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`, moved };
}

/**
 * A draft PO going out: status sent, a note on the job's timeline, and when every PO on the job is out, the job
 * moves from Materials Pending to Materials ordered. Returns true if the job moved.
 */
async function markSent(po: { id: string; jobId: string | null; number: number; status: string; vendor: { name: string } | null; lines: unknown[] }, userId: string) {
  const { customerId } = await loadPo(po.id);
  if (po.status === "draft" && customerId) {
    await db.$transaction([
      db.purchaseOrder.update({ where: { id: po.id }, data: { status: "sent", sentAt: new Date() } }),
      db.activity.create({ data: { type: "job_note", jobId: po.jobId, userId, customerId,
        body: `Purchase order #${po.number} sent to ${po.vendor?.name ?? "vendor"} (${po.lines.length} item${po.lines.length === 1 ? "" : "s"})` } }),
    ]);
    await audit(userId, "purchase_order", po.id, "send");
  }
  if (!po.jobId) return false;
  const job = await db.job.findUniqueOrThrow({ where: { id: po.jobId }, select: { stage: { select: { key: true } } } });
  if (job.stage?.key !== "materials_pending" || !(await allOrdered(po.jobId))) return false;
  const next = await productionStage("materials_ordered").catch(() => null);
  if (!next) return false;
  await moveProject(po.jobId, next.id, { userId, reason: "All purchase orders sent" });
  return true;
}

/** Status buttons: received (delivered), cancelled, or back to draft. */
export async function setPoStatusAction(f: FormData) {
  const session = await requireAccess("purchasing", "edit");
  const id = str(f, "id"), status = str(f, "status");
  if (!["draft", "received", "will_call", "issue", "cancelled", "sent"].includes(status)) throw new Error("Unknown status");
  const po = await loadPo(id);
  await ownPo(session, po);
  if (status === "sent" && po.status === "draft") {
    const full = await db.purchaseOrder.findUniqueOrThrow({ where: { id }, include: { vendor: { select: { name: true } }, lines: { select: { id: true } } } });
    if (!full.vendorId) redirect(msg(`/purchase-orders/${id}`, "error", "Pick the vendor first, then Save."));
    const moved = await markSent(full, session.user.id);
    refresh(po.jobId, id);
    redirect(msg(`/purchase-orders/${id}`, "ok", moved ? "Marked sent. Every PO for this job is out, so the job moved to Materials ordered." : "Marked sent."));
  }
  await deliveryStatus(id, status, str(f, "deliveryNote"), session.user.id);
  refresh(po.jobId, id);
  const label = { draft: "Back to draft.", received: "Marked delivered.", will_call: "Marked ready for will call.", issue: "Marked short / damaged.", cancelled: "PO cancelled.", sent: "Reopened as sent." }[status];
  redirect(msg(`/purchase-orders/${id}`, "ok", label!));
}

/** Sets a PO's delivery status, with a note on the job's timeline for delivered / will call / short. */
async function deliveryStatus(id: string, status: string, note: string, userId: string) {
  const po = await db.purchaseOrder.update({ where: { id }, data: { status, deliveryNote: status === "issue" || status === "will_call" ? note || null : null,
    receivedAt: status === "received" || status === "will_call" ? new Date() : null, ...(status === "draft" ? { sentAt: null } : {}) },
    select: { jobId: true, number: true, vendor: { select: { name: true } }, job: { select: { customerId: true } }, pergolaInstall: { select: { customerId: true } } } });
  const customerId = po.job?.customerId ?? po.pergolaInstall?.customerId;
  await audit(userId, "purchase_order", id, "status", { to: status, note });
  const what = { received: "delivered", will_call: "ready for will call", issue: "short / damaged" }[status as "received"];
  if (what && customerId) await db.activity.create({ data: { type: "job_note", jobId: po.jobId, customerId, userId,
    body: `PO #${po.number}${po.vendor ? ` (${po.vendor.name})` : ""} ${what}${note ? `: ${note}` : ""}` } });
}

/** Quick delivery buttons on the job page. */
export async function setDeliveryAction(id: string, status: "received" | "will_call" | "issue" | "sent", note: string): Promise<{ error?: string }> {
  const session = await requireAccess("purchasing", "edit");
  const po = await loadPo(id);
  await ownPo(session, po);
  if (!["sent", "issue", "received", "will_call"].includes(po.status)) return { error: "Send the PO first." };
  if (status === "issue" && !note.trim()) return { error: "Say what was short or damaged." };
  await deliveryStatus(id, status, note.trim().slice(0, 500), session.user.id);
  refresh(po.jobId, id);
  return {};
}

/** Deletes a draft PO (sent ones are cancelled instead, so the vendor history stays). */
export async function deletePoAction(f: FormData) {
  const session = await requireAccess("purchasing", "edit");
  const id = str(f, "id");
  const po = await loadPo(id);
  await ownPo(session, po);
  if (po.status !== "draft") redirect(msg(`/purchase-orders/${id}`, "error", "Only drafts can be deleted. Cancel a sent PO instead."));
  await db.purchaseOrder.delete({ where: { id } });
  await audit(session.user.id, "purchase_order", id, "delete", { number: po.number });
  refresh(po.jobId);
  redirect(msg(poHome(po), "ok", `Draft PO #${po.number} deleted.`) + (po.jobId ? "#purchase-orders" : ""));
}
