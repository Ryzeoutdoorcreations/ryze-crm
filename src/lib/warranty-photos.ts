/**
 * Photos a customer adds to their own warranty / service request in the portal (David 2026-12-31).
 * They're ordinary JobPhotos on the service call's work job, tagged Issue, with nobody on the team as the taker, so they show
 * on the service call, on the customer's Photos tab and to the crew on the visit without anything extra.
 */
import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { audit } from "./audit";
import { notify } from "./notifications";
import { savePhoto } from "./photos";
import { MAX_REQUEST_PHOTOS } from "./warranty-photo-limits";

const MAX_BYTES = 4_000_000;

/** The photos the customer added themselves (they can always see these again; the team's own Issue photos stay private). */
export const CLIENT_PHOTOS = { phase: "issue", takenById: null, punchItemId: null, job: { serviceCall: { isNot: null } } } satisfies Prisma.JobPhotoWhereInput;

/** Portal photos are always re-saved as JPEG on the phone, so anything else isn't from our form. */
const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** Adds one photo to the customer's own open request. Throws a message they can read. */
export async function addRequestPhoto(customerId: string, callId: string, p: { bytes: Buffer; thumb: Buffer | null; takenAt: number | null }) {
  const call = await db.serviceCall.findFirst({ where: { id: callId, customerId }, select: { jobId: true, status: true } });
  if (!call) throw new Error("We couldn't find that request.");
  if (call.status !== "open") throw new Error("That request is closed. Please send a new one.");
  if (p.bytes.length > MAX_BYTES) throw new Error("That photo is too big.");
  if (!isJpeg(p.bytes)) throw new Error("That isn't a photo.");
  if ((await db.jobPhoto.count({ where: { ...CLIENT_PHOTOS, jobId: call.jobId } })) >= MAX_REQUEST_PHOTOS) throw new Error(`A request can have up to ${MAX_REQUEST_PHOTOS} photos.`);
  const t = p.takenAt;
  const id = await savePhoto({ customerId, jobId: call.jobId, phase: "issue", mime: "image/jpeg",
    takenAt: t && t > 1_500_000_000_000 && t < Date.now() + 86_400_000 ? new Date(t) : new Date() }, p.bytes, p.thumb && p.thumb.length < 400_000 && isJpeg(p.thumb) ? p.thumb : null);
  await audit(null, "customer", customerId, "photo_add", { id, tag: "issue", jobId: call.jobId, via: "portal" });
  return id;
}

const NOTE = "The customer added";

/**
 * All the photos picked are up: one line in the service call's notes, and (for photos added to a request the team already
 * heard about) an alert. Only counts photos since the last note, so calling it again does nothing.
 */
export async function requestPhotosAdded(customerId: string, callId: string, alertTeam: boolean) {
  const call = await db.serviceCall.findFirst({ where: { id: callId, customerId }, select: { id: true, number: true, jobId: true,
    customer: { select: { displayName: true } }, job: { select: { projectManagerId: true } } } });
  if (!call) return 0;
  const last = await db.activity.findFirst({ where: { jobId: call.jobId, type: "job_note", userId: null, body: { startsWith: NOTE } }, orderBy: { occurredAt: "desc" }, select: { occurredAt: true } });
  const n = await db.jobPhoto.count({ where: { ...CLIENT_PHOTOS, jobId: call.jobId, ...(last ? { createdAt: { gt: last.occurredAt } } : {}) } });
  if (!n) return 0;
  const what = `${n} ${n === 1 ? "photo" : "photos"}`;
  await db.activity.create({ data: { type: "job_note", body: `${NOTE} ${what} in their portal.`, jobId: call.jobId, customerId } });
  if (alertTeam) {
    await notify(await serviceTeam(call.job.projectManagerId), "service_request", { title: `📷 ${call.customer.displayName} added ${what}`, body: `Service request #${call.number}`,
      url: `/service/${call.id}#photos`, tag: `service-${call.id}` }, { alert: "service_request", own: [call.job.projectManagerId] }).catch((e) => console.error("service photo alert failed", e));
  }
  return n;
}

/** Who hears about portal service requests: project managers, the office, and the job's own PM. */
export async function serviceTeam(projectManagerId: string | null | undefined) {
  const team = await db.user.findMany({ where: { active: true, deletedAt: null, OR: [{ role: { key: { in: ["production_manager", "office"] } } }, ...(projectManagerId ? [{ id: projectManagerId }] : [])] }, select: { id: true } });
  return team.map((u) => u.id);
}
