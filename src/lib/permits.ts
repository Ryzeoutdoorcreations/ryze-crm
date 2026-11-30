import { db } from "@/lib/db";
import { audit } from "@/lib/audit";

export const PERMIT_KINDS: Record<string, string> = { hoa: "HOA approval", city: "City permit", bluestake: "811 / Blue Stake", other: "Other" };
export const PERMIT_STATUS: Record<string, { label: string; dot: string }> = {
  needed: { label: "Not submitted", dot: "bg-slate-400" }, submitted: { label: "Waiting", dot: "bg-amber-500" },
  approved: { label: "Approved", dot: "bg-green-600" }, denied: { label: "Denied", dot: "bg-red-600" },
};
/** Flag a submitted permit on the Projects page after this many days without an answer. */
export const PERMIT_WAIT_DAYS = 14;

const azDay = (v: string) => (v ? new Date(`${v}T12:00:00-07:00`) : null);

export async function addPermit(userId: string, jobId: string, kind: string, name?: string) {
  const k = kind in PERMIT_KINDS ? kind : "other";
  const p = await db.jobPermit.create({ data: { jobId, kind: k, name: (name?.trim() || PERMIT_KINDS[k]).slice(0, 120) } });
  await audit(userId, "job", jobId, "permit_add", { id: p.id, kind: k });
  return p;
}

export async function updatePermit(userId: string, id: string, f: { status: string; submittedAt: string; approvedAt: string; number: string; notes: string; name: string }) {
  const status = f.status in PERMIT_STATUS ? f.status : "needed";
  let submittedAt = azDay(f.submittedAt), approvedAt = azDay(f.approvedAt);
  // Picking a status fills in today's date when it's blank.
  if (status !== "needed" && !submittedAt) submittedAt = new Date();
  if ((status === "approved" || status === "denied") && !approvedAt) approvedAt = new Date();
  if (status === "needed") { submittedAt = null; approvedAt = null; }
  if (status === "submitted") approvedAt = null;
  const p = await db.jobPermit.update({ where: { id }, data: { status, submittedAt, approvedAt, number: f.number.trim().slice(0, 80) || null, notes: f.notes.trim().slice(0, 2000) || null,
    ...(f.name.trim() ? { name: f.name.trim().slice(0, 120) } : {}) } });
  await audit(userId, "job", p.jobId, "permit_update", { id, status });
  if (status === "approved" || status === "denied") {
    const job = await db.job.findUniqueOrThrow({ where: { id: p.jobId }, select: { customerId: true } });
    await db.activity.create({ data: { type: "job_note", jobId: p.jobId, customerId: job.customerId, userId, body: `${p.name}: ${PERMIT_STATUS[status].label.toLowerCase()}` } });
  }
  return p;
}
