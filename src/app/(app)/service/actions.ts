"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCustomer, customerScope } from "@/lib/scope";
import { createJobNumbered, moveProject, productionStage } from "@/lib/sales-flow";
import { completeVisit, editServiceVisit, scheduleVisit, spanLabel } from "@/lib/visits";
import { autoSendUpdates } from "@/lib/customer-updates";
import { createInvoice } from "@/lib/invoices";
import { COVERAGE, REPORTED_VIA, checkCategory, nextServiceNumber, warrantyConfig, warrantyStart, DEFAULT_WARRANTY, saveWarrantyConfig, UNITS,
  type LengthUnit, type WarrantyTerm } from "@/lib/warranty";
import { can } from "@/lib/permissions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, k: "ok" | "error", msg: string) => redirect(`/service/${id}?${k}=${encodeURIComponent(msg)}`);

async function callFor(id: string, action: "view" | "edit" = "edit") {
  const session = await requireAccess("warranty", action);
  const call = await db.serviceCall.findUniqueOrThrow({ where: { id }, select: { id: true, number: true, jobId: true, customerId: true, status: true } });
  await assertCustomer(session, call.customerId);
  return { session, call };
}
const refresh = (c: { id: string; jobId: string; customerId: string }) => {
  for (const p of ["/service", `/service/${c.id}`, "/production", "/production/calendar", "/crew", "/jobs", `/jobs/${c.jobId}`, `/customers/${c.customerId}`]) revalidatePath(p);
};

/** Customer search on "New service call". */
export async function searchServiceCustomersAction(q: string) {
  const session = await requireAccess("warranty", "create");
  const term = q.trim();
  if (term.length < 2) return [];
  const digits = term.replace(/\D/g, "");
  const rows = await db.customer.findMany({ where: { isTest: false, AND: [customerScope(session)], OR: [
    { displayName: { contains: term, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }, { phone2: { contains: digits } }] : []),
    { email: { contains: term, mode: "insensitive" } }, { properties: { some: { street1: { contains: term, mode: "insensitive" } } } }] },
    orderBy: { displayName: "asc" }, take: 10, select: { id: true, displayName: true, billingCity: true, properties: { select: { street1: true, city: true }, take: 1 },
      _count: { select: { jobs: true } } } });
  return rows.map((c) => ({ id: c.id, name: c.displayName, jobs: c._count.jobs,
    where: [c.properties[0]?.street1, c.properties[0]?.city ?? c.billingCity].filter(Boolean).join(", ") }));
}

/** Opens a service call: a new job in the Service Calls column, with the problem as its first note. */
export async function createServiceCallAction(f: FormData) {
  const session = await requireAccess("warranty", "create");
  const customerId = str(f, "customerId"), originalJobId = str(f, "originalJobId") || null, category = str(f, "category") || null;
  const issue = str(f, "issue"), via = str(f, "reportedVia");
  await assertCustomer(session, customerId);
  if (!issue) redirect(`/service/new?customer=${customerId}&error=${encodeURIComponent("Describe the problem.")}`);
  const cfg = await warrantyConfig();
  const original = originalJobId ? await db.job.findFirst({ where: { id: originalJobId, customerId },
    select: { id: true, number: true, propertyId: true, completedAt: true, stageEnteredAt: true, stage: { select: { key: true } } } }) : null;
  const check = checkCategory(original ? warrantyStart(original) : null, category, cfg.terms);
  const [stage, prop] = await Promise.all([productionStage("repairs"),
    original?.propertyId ? null : db.property.findFirst({ where: { customerId }, orderBy: { isBilling: "desc" }, select: { id: true } })]);
  const number = await nextServiceNumber();
  const job = await createJobNumbered({ title: `Service #${number}: ${issue.split("\n")[0].slice(0, 70)}`, customerId,
    propertyId: original?.propertyId ?? prop?.id ?? null, stageId: stage.id, contractValue: 0, projectManagerId: session.user.id });
  const call = await db.serviceCall.create({ data: { number, customerId, originalJobId: original?.id ?? null, jobId: job.id, category, issue,
    coverage: check.covered === true ? "warranty" : check.covered === false ? "billable" : "check",
    reportedVia: via in REPORTED_VIA ? via : null, createdById: session.user.id } });
  await db.activity.create({ data: { type: "job_note", body: issue, jobId: job.id, customerId, userId: session.user.id } });
  await db.activity.create({ data: { type: "project_created", jobId: job.id, customerId, userId: session.user.id,
    body: `Service call #${number} opened${original ? ` on job #${original.number}` : ""}${check.term ? ` (${check.term.label})` : ""}` } });
  await audit(session.user.id, "service_call", call.id, "create", { customerId, originalJobId, category });
  refresh({ id: call.id, jobId: job.id, customerId });
  redirect(`/service/${call.id}?ok=${encodeURIComponent(`Service call #${number} opened. Book a visit below when you're ready.`)}`);
}

export async function updateServiceCallAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  const originalJobId = str(f, "originalJobId") || null, category = str(f, "category") || null, issue = str(f, "issue");
  if (originalJobId && !(await db.job.findFirst({ where: { id: originalJobId, customerId: call.customerId }, select: { id: true } }))) back(call.id, "error", "That job isn't this customer's.");
  await db.serviceCall.update({ where: { id: call.id }, data: { originalJobId, category, ...(issue ? { issue } : {}) } });
  await audit(session.user.id, "service_call", call.id, "update", { originalJobId, category });
  refresh(call);
  back(call.id, "ok", "Saved.");
}

export async function setCoverageAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  const coverage = str(f, "coverage");
  if (!(coverage in COVERAGE)) back(call.id, "error", "Pick warranty or billable.");
  await db.serviceCall.update({ where: { id: call.id }, data: { coverage } });
  await db.activity.create({ data: { type: "job_note", jobId: call.jobId, customerId: call.customerId, userId: session.user.id,
    body: `Marked ${COVERAGE[coverage as keyof typeof COVERAGE]}` } });
  await audit(session.user.id, "service_call", call.id, "coverage", { coverage });
  refresh(call);
}

export async function scheduleServiceVisitAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  try {
    await scheduleVisit({ jobId: call.jobId, day: str(f, "day"), time: str(f, "time"), days: Number(str(f, "days")) || 1, endTime: str(f, "endTime"),
      crewIds: f.getAll("crewIds").map(String).filter(Boolean), instructions: str(f, "instructions"), title: `Service #${call.number}` }, session.user.id);
  } catch (e) {
    back(call.id, "error", (e as Error).message);
  }
  await autoSendUpdates(call.jobId, session.user.id);
  refresh(call);
  back(call.id, "ok", "Visit booked. It's on the production calendar and in the crew's My jobs.");
}

/** Changes a booked visit's day and times. A new day or arrive time goes to the customer the same way a booking does. */
export async function editServiceVisitAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  if (call.status !== "open") back(call.id, "error", "This service call is closed. Reopen it to change the visit.");
  const found = await db.visit.findFirst({ where: { id: str(f, "visitId"), jobId: call.jobId }, select: { id: true } });
  if (!found) back(call.id, "error", "That visit isn't on this service call anymore.");
  const began = new Date();
  let res: Awaited<ReturnType<typeof editServiceVisit>>;
  try {
    res = await editServiceVisit(found!.id, { day: str(f, "day"), time: str(f, "time"), endTime: str(f, "endTime") }, session.user.id);
  } catch (e) {
    return back(call.id, "error", (e as Error).message);
  }
  if (!res.changed) back(call.id, "ok", "Nothing changed. The visit is still at the same time.");
  await autoSendUpdates(call.jobId, session.user.id);
  const told = await db.jobCustomerUpdate.findFirst({ where: { jobId: call.jobId, kind: "service", ref: res.visit.startAt!.toISOString(), sentAt: { gte: began } }, select: { channels: true } });
  refresh(call);
  back(call.id, "ok", `Visit changed to ${spanLabel(res.visit.startAt!, res.visit.endAt)}.${told ? ` The customer was told by ${told.channels.replace(" + ", " and ")}.` : ""}`);
}

export async function completeServiceVisitAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  const visit = await db.visit.findFirst({ where: { id: str(f, "visitId"), jobId: call.jobId }, select: { id: true } });
  if (visit) await completeVisit(visit.id, str(f, "done") === "1", session.user.id);
  refresh(call);
}

export async function addServiceNoteAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  const body = str(f, "body");
  if (body) await db.activity.create({ data: { type: "job_note", body, jobId: call.jobId, customerId: call.customerId, userId: session.user.id } });
  refresh(call);
}

/** Not covered: a draft invoice for the assessment fee, on the service call's job. */
export async function billAssessmentAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  if (!can(session.perms, "financials", "create")) back(call.id, "error", "Your role can't create invoices. Ask the office to bill it.");
  const fee = (await warrantyConfig()).assessmentFee;
  try {
    await createInvoice({ customerId: call.customerId, jobId: call.jobId, kind: "standard", subject: `Service call #${call.number}: assessment fee`, amount: fee }, session.user.id);
  } catch (e) { back(call.id, "error", (e as Error).message); }
  refresh(call);
  back(call.id, "ok", `Draft invoice made for the $${fee} assessment fee. Open it to send it to the customer.`);
}

/** Fixed, cancelled, or reopened. The call's job moves to Closed Out, Cancelled or back to Service Calls to match. */
export async function fixServiceCallAction(f: FormData) { f.set("status", "done"); return closeServiceCallAction(f); }
export async function cancelServiceCallAction(f: FormData) { f.set("status", "cancelled"); return closeServiceCallAction(f); }
export async function closeServiceCallAction(f: FormData) {
  const { session, call } = await callFor(str(f, "id"));
  const status = str(f, "status"), resolution = str(f, "resolution");
  if (!["done", "cancelled", "open"].includes(status)) back(call.id, "error", "Unknown status.");
  await db.serviceCall.update({ where: { id: call.id }, data: { status, closedAt: status === "open" ? null : new Date(), ...(status !== "open" ? { resolution: resolution || null } : {}) } });
  const stage = await productionStage(status === "done" ? "closed_out" : status === "cancelled" ? "cancelled" : "repairs");
  await moveProject(call.jobId, stage.id, { userId: session.user.id, reason: resolution || undefined });
  await audit(session.user.id, "service_call", call.id, status === "open" ? "reopen" : status, { resolution });
  refresh(call);
  back(call.id, "ok", status === "done" ? "Marked fixed." : status === "cancelled" ? "Service call cancelled." : "Reopened.");
}

// ───────────── Settings > Warranty ─────────────

export async function requireWarrantyAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!can(s.perms, "settings") && !can(s.perms, "warranty", "edit")) redirect("/");
  return s;
}

export async function saveWarrantyAction(f: FormData) {
  const session = await requireWarrantyAdmin();
  const keys = f.getAll("key").map(String);
  const terms: WarrantyTerm[] = [];
  keys.forEach((key, i) => {
    const label = String(f.getAll("label")[i] ?? "").trim();
    if (!label || f.getAll("remove").map(String).includes(key)) return;
    const unit = String(f.getAll("unit")[i] ?? "years") as LengthUnit;
    terms.push({ key: key || `c${Date.now().toString(36)}${i}`, label, unit: unit in UNITS ? unit : "years",
      amount: Math.max(0, Math.round(Number(f.getAll("amount")[i]) || 0)), keywords: String(f.getAll("keywords")[i] ?? "").trim() });
  });
  const fee = Number(str(f, "assessmentFee").replace(/[$,\s]/g, ""));
  await saveWarrantyConfig({ terms: terms.length ? terms : DEFAULT_WARRANTY.terms, exclusions: str(f, "exclusions"),
    assessmentFee: Number.isFinite(fee) && fee >= 0 ? Math.round(fee * 100) / 100 : DEFAULT_WARRANTY.assessmentFee });
  await audit(session.user.id, "setting", "warranty.config", "update");
  revalidatePath("/settings/warranty"); revalidatePath("/service");
  redirect(`/settings/warranty?ok=${encodeURIComponent("Warranty settings saved.")}`);
}
