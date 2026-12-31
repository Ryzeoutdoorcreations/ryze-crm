"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/lib/notifications";
import { portalCustomerId, portalSignOut, requestLoginLink } from "@/lib/portal";
import { recordPortalMessage } from "@/lib/customer-texts";
import { createJobNumbered, productionStage } from "@/lib/sales-flow";
import { requestPhotosAdded, serviceTeam } from "@/lib/warranty-photos";
import { checkCategory, nextServiceNumber, warrantyConfig, warrantyStart, categoryFor } from "@/lib/warranty";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function me() {
  const id = await portalCustomerId();
  if (!id) redirect("/portal?expired=1");
  return id;
}

/** The sign-in form: email or mobile number → a link by email or text. */
export async function requestLinkAction(f: FormData) {
  const contact = str(f, "contact");
  const isEmail = contact.includes("@");
  if (!contact || (!isEmail && contact.replace(/\D/g, "").length < 10)) redirect(`/portal?error=${encodeURIComponent("Type the email address or mobile number we have on file for you.")}`);
  const h = await headers();
  const ip = h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const r = await requestLoginLink(contact, ip);
  if (!r.ok) redirect(`/portal?error=${encodeURIComponent(r.error)}`);
  redirect(`/portal?sent=${isEmail ? "email" : "text"}`);
}

export async function signOutAction() {
  await portalSignOut();
  redirect("/portal?out=1");
}

/** A message to the team. It shows up on the customer's Texts conversation in RyzeOS; the team answers by text. */
export async function sendPortalMessageAction(f: FormData) {
  const customerId = await me();
  const body = str(f, "body");
  if (!body) redirect("/portal?tab=messages#compose");
  await recordPortalMessage(customerId, body);
  revalidatePath("/portal");
  redirect("/portal?tab=messages&ok=sent#compose");
}

/**
 * "Request service": opens a service call just like the office does on /service/new, in the Service Calls column with
 * coverage worked out from the warranty, and alerts the project manager and office. Gives the request back so the form can
 * send its photos to /portal/request-photo.
 */
export async function requestServiceAction(f: FormData): Promise<{ id: string; number: number } | { error: string }> {
  const customerId = await me();
  const issue = str(f, "issue").slice(0, 2000);
  const originalJobId = str(f, "jobId") || null;
  if (!issue) return { error: "Tell us what's going on so we can help." };
  // One open request a day from the portal is plenty; more go through as messages instead.
  const recent = await db.serviceCall.count({ where: { customerId, reportedVia: "portal", createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
  if (recent >= 3) return { error: "We already have your requests from today. Send us a message or call us if anything else comes up." };

  const cfg = await warrantyConfig();
  const original = originalJobId ? await db.job.findFirst({ where: { id: originalJobId, customerId, serviceCall: null },
    select: { id: true, number: true, title: true, propertyId: true, projectManagerId: true, completedAt: true, stageEnteredAt: true, stage: { select: { key: true } } } }) : null;
  const category = categoryFor(issue, cfg.terms)?.key ?? null;
  const check = checkCategory(original ? warrantyStart(original) : null, category, cfg.terms);
  const [stage, prop] = await Promise.all([productionStage("repairs"),
    original?.propertyId ? null : db.property.findFirst({ where: { customerId }, orderBy: { isBilling: "desc" }, select: { id: true } })]);
  const number = await nextServiceNumber();
  const job = await createJobNumbered({ title: `Service #${number}: ${issue.split("\n")[0].slice(0, 70)}`, customerId,
    propertyId: original?.propertyId ?? prop?.id ?? null, stageId: stage.id, contractValue: 0, projectManagerId: original?.projectManagerId ?? null });
  // The customer's own guess at the category is only a starting point: the PM always confirms coverage, so it starts at "check".
  const call = await db.serviceCall.create({ data: { number, customerId, originalJobId: original?.id ?? null, jobId: job.id, category: check.term ? category : null,
    issue, coverage: "check", reportedVia: "portal" } });
  await db.activity.create({ data: { type: "job_note", body: `From the customer portal: ${issue}`, jobId: job.id, customerId } });
  await db.activity.create({ data: { type: "project_created", jobId: job.id, customerId,
    body: `Service call #${number} requested by the customer in their portal${original ? ` on job #${original.number}` : ""}` } });
  await audit(null, "service_call", call.id, "create", { customerId, originalJobId, via: "portal" });

  const c = await db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { displayName: true } });
  const team = await serviceTeam(original?.projectManagerId);
  await notify(team, "service_request", { title: `🛠️ Service request from ${c.displayName}`, body: issue.slice(0, 200), url: `/service/${call.id}`, tag: `service-${call.id}` }, { alert: "service_request", own: [original?.projectManagerId] })
    .catch((e) => console.error("service request alert failed", e));
  revalidatePath("/service");
  revalidatePath("/portal");
  return { id: call.id, number };
}

/** The photos the customer picked are up. `later`: added to a request that was already in, so the team gets an alert. */
export async function requestPhotosDoneAction(callId: string, later: boolean) {
  await requestPhotosAdded(await me(), String(callId), later === true);
  revalidatePath("/portal");
  revalidatePath(`/service/${callId}`);
}
