/**
 * Siro (appointment recordings) ↔ CRM.
 *  1. Every sales appointment is sent to Siro as an "engagement" (its id is the CRM appointment id), with the customer
 *     as the account, the rep as the user and the deal as the opportunity, so Siro links each recording to it.
 *  2. Siro calls /api/public/siro when a recording is processed and linked; we save its summary and link on the
 *     appointment, the customer and the deal.
 *  3. A recording Siro processed but couldn't link is linked to the rep's appointment by RyzeOS, only when exactly one
 *     appointment fits (David 2026-12-20); otherwise it stays unlinked in Siro for someone to link by hand.
 * Netlify env: SIRO_CLIENT_ID, SIRO_CLIENT_SECRET (Siro → API access → client app), SIRO_WEBHOOK_SECRET (whsec_…).
 * Docs: https://docs.siro.ai
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { integrationOn, switchedOffMessage } from "./integration-switch";
import { PROPERTY_ORDER } from "@/lib/properties";
import { getSetting } from "./settings";
import { MATCH_BEFORE_MS, MATCH_REASON, matchRecording, parseUserMap } from "./siro-match";

const AUTH = process.env.SIRO_AUTH_URL ?? "https://auth.siro.ai/oauth2/token";
const FN = (process.env.SIRO_FUNCTIONS_URL ?? "https://functions.siro.ai/api-externalApi/v1").replace(/\/$/, "");
/** Siro API gateway (recording links). docs.siro.ai/api-references/put-recording-crm-link */
const API = (process.env.SIRO_API_URL ?? "https://api.siro.ai").replace(/\/$/, "");
const id = () => (process.env.SIRO_CLIENT_ID ?? "").trim();
const sec = () => (process.env.SIRO_CLIENT_SECRET ?? "").trim();
const hookSecret = () => (process.env.SIRO_WEBHOOK_SECRET ?? "").trim();
export const siroKeysSet = () => !!id() && !!sec();
/** Keys set and not switched off in Settings > Integrations. */
export const siroReady = async () => siroKeysSet() && await integrationOn("siro");

let cached: { token: string; until: number } | null = null;
async function accessToken() {
  if (cached && cached.until > Date.now()) return cached.token;
  if (siroKeysSet() && !(await integrationOn("siro"))) throw new Error(switchedOffMessage("siro"));
  if (!siroKeysSet()) throw new Error("SIRO_CLIENT_ID and SIRO_CLIENT_SECRET aren't set in Netlify.");
  const res = await fetch(AUTH, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id(), client_secret: sec() }), cache: "no-store" });
  const j = await res.json().catch(() => ({})) as { access_token?: string; expires_in?: number; error?: string; error_description?: string; message?: string };
  if (!res.ok || !j.access_token) throw new Error(`Siro sign-in failed: ${j.error_description ?? j.error ?? j.message ?? `error ${res.status}`}`);
  cached = { token: j.access_token, until: Date.now() + Math.max(60, (j.expires_in ?? 3600) - 120) * 1000 };
  return cached.token;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${FN}${path}`, { method, headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json", Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const j = await res.json().catch(() => ({})) as { message?: string; error?: string };
  if (!res.ok) throw new Error(`Siro: ${j.message ?? j.error ?? `error ${res.status}`}`);
  return j as T;
}

export async function siroStatus() {
  const keys = { SIRO_CLIENT_ID: !!id(), SIRO_CLIENT_SECRET: !!sec(), SIRO_WEBHOOK_SECRET: !!hookSecret() };
  if (!siroKeysSet()) return { keys, ok: null as boolean | null, error: null as string | null };
  try { await accessToken(); return { keys, ok: true, error: null }; }
  catch (e) { return { keys, ok: false, error: (e as Error).message }; }
}

const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");

/** Sends one appointment to Siro (create or update; cancelled ones are marked deleted). */
export async function pushAppointmentToSiro(appointmentId: string) {
  const a = await db.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: {
    customer: { include: { properties: { take: 1, orderBy: PROPERTY_ORDER } } }, assignedTo: { select: { id: true, name: true, email: true } },
    opportunity: { include: { stage: true, property: true } } } });
  const c = a.customer, prop = a.opportunity?.property ?? c.properties[0] ?? null;
  const street = prop?.street1 ?? c.billingStreet1, city = prop?.city ?? c.billingCity, state = prop?.state ?? c.billingState, zip = prop?.zip ?? c.billingZip;
  const phone = digits(c.phone);
  const account = { externalId: c.id, name: c.displayName,
    ...(street && city ? { addresses: [{ street, city, state: state ?? "AZ", zip: zip ?? "", country: "US" }] } : {}),
    ...(prop?.latitude != null && prop?.longitude != null ? { latitude: prop.latitude, longitude: prop.longitude } : {}),
    phoneNumbers: phone ? [phone.length === 10 ? `+1${phone}` : `+${phone}`] : [], emailAddresses: c.email ? [c.email] : [] };
  const o = a.opportunity;
  const body = {
    externalId: a.id,
    subject: `${a.type === "sales" ? "Sales appointment" : "Appointment"}: ${c.displayName}`,
    content: a.notes ?? null,
    status: a.status,
    startTime: a.startAt.toISOString(), endTime: a.endAt.toISOString(),
    engagementType: { name: "Sales appointment", activityType: "APPOINTMENT", externalId: a.type },
    deletedAt: a.status === "cancelled" ? new Date().toISOString() : null,
    account,
    engagementUsers: a.assignedTo ? [{ externalId: a.assignedTo.id, email: a.assignedTo.email, name: a.assignedTo.name, shareOfSale: 1 }] : [],
    ...(o ? { opportunity: { externalId: o.id, name: o.title, amount: Number(o.value), disposition: o.stage.isWon ? "WON" : o.stage.isLost ? "LOST" : "OPEN",
      closedAt: o.closedAt?.toISOString() ?? null, opportunityStage: { externalId: o.stage.id, name: o.stage.name } } } : {}),
  };
  return call("PUT", "/integrations/sync/engagements", body);
}

/** Never lets Siro being down or not set up break booking. */
export async function pushAppointmentToSiroQuietly(appointmentId: string) {
  if (!(await siroReady())) return;
  // Practice appointments from training (test customers) stay inside RyzeOS.
  if (await db.appointment.count({ where: { id: appointmentId, customer: { isTest: true } } })) return;
  try { await pushAppointmentToSiro(appointmentId); } catch (e) { console.error("Siro sync failed", appointmentId, (e as Error).message); }
}

/** Sends every upcoming sales appointment (next 30 days), e.g. right after connecting. */
export async function pushUpcomingToSiro() {
  const list = await db.appointment.findMany({ where: { customer: { isTest: false }, startAt: { gte: new Date(Date.now() - 86_400_000), lte: new Date(Date.now() + 30 * 86_400_000) } }, select: { id: true } });
  let sent = 0; const errors: string[] = [];
  for (const a of list) { try { await pushAppointmentToSiro(a.id); sent++; } catch (e) { errors.push((e as Error).message); if (errors.length >= 3) break; } }
  return { sent, total: list.length, errors };
}

/** Svix signature: header "v1,<base64>" (space separated list), HMAC-SHA256 over "id.timestamp.body" with the base64 secret after "whsec_". */
export function siroSignatureOk(h: { id: string | null; timestamp: string | null; signature: string | null }, raw: string) {
  if (!hookSecret() || !h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const key = Buffer.from(hookSecret().replace(/^whsec_/, ""), "base64");
  const want = Buffer.from(createHmac("sha256", key).update(`${h.id}.${h.timestamp}.${raw}`).digest("base64"));
  return h.signature.split(" ").some((part) => {
    const [ver, sig] = part.split(",");
    if (ver !== "v1" || !sig) return false;
    const got = Buffer.from(sig);
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

type Ref = { id?: string; externalId?: string } | null | undefined;
type SiroEvent = { eventType?: string; recordingId?: string; siroUserId?: string; recordingProcessed?: boolean; recordingLinked?: boolean;
  crm?: { integrationConnectionId?: string; users?: Ref[]; engagement?: Ref; opportunity?: Ref; account?: Ref } | null };
type SiroRecording = { data?: { id: string; userId?: string | null; title?: string | null; result?: string | null; createdAt?: string; durationInMilliseconds?: number | null;
  links?: { web?: { self?: string } }; summary?: { name?: string; content?: string }[] | null; entityExtractions?: { name?: string; value?: unknown }[] | null;
  crm?: { users?: Ref[] } | null } };

const getRecording = (recId: string) =>
  call<SiroRecording>("GET", `/core/recordings/${encodeURIComponent(recId)}?showSummary=true&showEntityExtractions=true&showCrmLinks=true`).then((j) => j.data);

/** Links a Siro recording to the RyzeOS appointment (Siro Engagement whose CRM id is the appointment id). docs: put-recording-crm-link */
async function linkRecordingToAppointment(recId: string, appointmentId: string, integrationConnectionId: string) {
  const token = await accessToken();
  const res = await fetch(`${API}/v1/core/recordings/${encodeURIComponent(recId)}/link`, { method: "PUT",
    headers: { "x-siro-auth-token": token, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ dataType: "ENGAGEMENT", externalId: appointmentId, integrationConnectionId, trigger: "EXTERNAL_API_LINK" }),
    cache: "no-store", signal: AbortSignal.timeout(8000) });
  const j = await res.json().catch(() => ({})) as { error?: string; message?: string };
  if (!res.ok || j.error) throw new Error(`Siro wouldn't link the recording: ${j.error ?? j.message ?? `error ${res.status}`}`);
}

/** Remembers which RyzeOS user a Siro user is, from a recording Siro linked itself (used to match unlinked ones later). */
async function learnRep(siroUserId: string | undefined, userId: string | null | undefined) {
  if (!siroUserId || !userId) return;
  const map = parseUserMap(await getSetting("siro.userMap"));
  if (map[siroUserId] === userId) return;
  map[siroUserId] = userId;
  await db.setting.upsert({ where: { key: "siro.userMap" }, update: { value: JSON.stringify(map) }, create: { key: "siro.userMap", value: JSON.stringify(map) } });
}

/** The RyzeOS user behind a recording: a CRM user Siro already attached (we sync reps with their RyzeOS id), else one learned before. */
async function repFor(ev: SiroEvent, r: SiroRecording["data"]) {
  const ids = [...(ev.crm?.users ?? []), ...(r?.crm?.users ?? [])].map((u) => u?.externalId).filter((x): x is string => !!x);
  if (ids.length) {
    const found = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (found.length === 1) return found[0].id;
    if (found.length > 1) return null;
  }
  const siroUser = ev.siroUserId ?? r?.userId ?? undefined;
  return siroUser ? parseUserMap(await getSetting("siro.userMap"))[siroUser] ?? null : null;
}

/**
 * A recording Siro processed but couldn't link ("Suggested" / "Maybe" in Siro). If exactly one of the rep's appointments
 * covers when it was recorded, link it in Siro and save it here; otherwise leave it for someone to link by hand in Siro.
 */
async function autoLink(ev: SiroEvent, recId: string) {
  const conn = (await getSetting("siro.integrationConnectionId")).trim();
  if (!conn) return { waiting: true, autoLink: "skipped: no integration connection ID in Settings > Integrations > Siro" };
  if (await db.callRecording.count({ where: { siroRecordingId: recId } })) return { waiting: true, autoLink: "skipped: already saved" };
  const r = await getRecording(recId);
  const recordedAt = r?.createdAt ? new Date(r.createdAt) : null;
  const repId = await repFor(ev, r);
  const appointments = recordedAt ? (await db.appointment.findMany({
    where: { customer: { isTest: false }, status: { not: "cancelled" },
      startAt: { gte: new Date(recordedAt.getTime() - 12 * 3_600_000), lte: new Date(recordedAt.getTime() + MATCH_BEFORE_MS) } },
    select: { id: true, startAt: true, endAt: true, status: true, assignedToId: true, shadows: { select: { id: true } } } }))
    .map((a) => ({ ...a, shadowIds: a.shadows.map((x) => x.id) })) : [];
  const m = matchRecording({ recordedAt, repId, appointments });
  if (!m.ok) return { waiting: true, autoLink: `left unlinked: ${MATCH_REASON[m.reason]}` };
  // Make sure Siro has the appointment (it may have been booked before Siro was connected), then link to it.
  await pushAppointmentToSiro(m.appointmentId).catch((e) => console.error("Siro sync before link failed", m.appointmentId, (e as Error).message));
  try { await linkRecordingToAppointment(recId, m.appointmentId, conn); }
  catch (e) { return { waiting: true, autoLink: `left unlinked: ${(e as Error).message}` }; }
  const appt = await db.appointment.findUniqueOrThrow({ where: { id: m.appointmentId }, select: { id: true, customerId: true, opportunityId: true } });
  return { ...(await saveRecording(recId, appt, appt.customerId, appt.opportunityId, r)), autoLinked: m.appointmentId };
}

export async function handleSiroEvent(ev: SiroEvent) {
  const recId = ev.recordingId;
  if (!recId) return { ignored: "no recording" };
  if (ev.eventType === "integrations.recordingDeleted") {
    await db.callRecording.deleteMany({ where: { siroRecordingId: recId } });
    return { deleted: true };
  }
  // Siro says to act once the recording is both processed and linked (the two events can come in either order).
  if (ev.recordingProcessed && !ev.recordingLinked) return autoLink(ev, recId);
  if (!ev.recordingProcessed || !ev.recordingLinked) return { waiting: true };
  const apptId = ev.crm?.engagement?.externalId, oppId = ev.crm?.opportunity?.externalId, custId = ev.crm?.account?.externalId;
  const appt = apptId ? await db.appointment.findUnique({ where: { id: apptId }, select: { id: true, customerId: true, opportunityId: true, assignedToId: true } }) : null;
  const opp = !appt && oppId ? await db.opportunity.findUnique({ where: { id: oppId }, select: { id: true, customerId: true } }) : null;
  const customerId = appt?.customerId ?? opp?.customerId ?? (custId && (await db.customer.findUnique({ where: { id: custId }, select: { id: true } }))?.id) ?? null;
  if (!customerId) return { ignored: "not linked to a CRM appointment" };
  await learnRep(ev.siroUserId, appt?.assignedToId);
  return saveRecording(recId, appt, customerId, appt?.opportunityId ?? opp?.id ?? null);
}

async function saveRecording(recId: string, appt: { id: string } | null, customerId: string, opportunityId: string | null, fetched?: SiroRecording["data"]) {
  const r = fetched ?? await getRecording(recId);
  const summary = (r?.summary ?? []).filter((s) => s.content?.trim()).map((s) => (s.name ? `${s.name}\n${s.content!.trim()}` : s.content!.trim())).join("\n\n") || null;
  const details = (r?.entityExtractions ?? []).filter((e) => e.name && e.value != null && e.value !== "").map((e) => ({ name: e.name!, value: typeof e.value === "string" ? e.value : JSON.stringify(e.value) }));
  const data = { appointmentId: appt?.id ?? null, customerId, opportunityId, title: r?.title ?? null, summary, details: details.length ? details : Prisma.DbNull,
    link: r?.links?.web?.self ?? null, durationMs: r?.durationInMilliseconds ?? null, result: r?.result ?? null, recordedAt: r?.createdAt ? new Date(r.createdAt) : null };
  const before = await db.callRecording.findUnique({ where: { siroRecordingId: recId }, select: { id: true } });
  await db.callRecording.upsert({ where: { siroRecordingId: recId }, update: data, create: { siroRecordingId: recId, ...data } });
  if (!before) {
    const mins = data.durationMs ? ` (${Math.round(data.durationMs / 60_000)} min)` : "";
    await db.activity.create({ data: { type: "recording", customerId, opportunityId,
      body: `Siro recording${mins}${data.title ? `: ${data.title}` : ""}${summary ? `\n\n${summary.slice(0, 1500)}` : ""}${data.link ? `\n\nListen in Siro: ${data.link}` : ""}` } });
  }
  return { saved: true, created: !before };
}
