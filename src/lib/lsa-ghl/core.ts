/**
 * Google Local Services (LSA) leads → GoHighLevel: the pure part (no database, no network).
 *
 * Ported from the Python script Boundless Media (Nico) supplied, lsa_to_ghl.py, keeping its logic:
 *   - the same two GAQL queries (local_services_lead + optional local_services_lead_conversation),
 *   - skip WIPED_OUT / DISABLED leads and leads with no phone and no email,
 *   - the same GoHighLevel contact (source "Google LSA", tags "lsa lead", "google lsa", "ryze" + "lsa <type>"),
 *     note text, and optional opportunity for new contacts.
 * GoHighLevel workflows trigger on those tags, so DEFAULT_TAGS / typeTag must not change without asking David.
 *
 * Differences from the script (on purpose):
 *   - dedupe is a database table (LsaGhlLead), not lsa_sync_state.json;
 *   - the "since" time is written in the Google Ads account's time zone (creation_date_time is in that zone);
 *   - lead resource names are checked before they go into a query;
 *   - the note says when Google has credited a lead. It never states a dollar price: the Google Ads API has no
 *     per-lead charge amount (only lead_charged true/false and credit_details.credit_state).
 *   - safety review 2026-12-17 (David): GoHighLevel's upsert REPLACES every tag on an existing contact and overwrites its
 *     name/source. So the contact body carries no tags and no "LSA Lead" placeholder name; tags are added with the
 *     additive Add Tags call, and only to a contact this sync just created. Contacts that already exist in GoHighLevel
 *     (e.g. the lead already came in through the existing LSA path) are left alone. See run.ts.
 *
 * Everything here is tested with fixtures in src/lib/lsa-ghl/__tests__.
 */
import { e164 } from "../phone";

export const SKIP_STATUSES = new Set(["WIPED_OUT", "DISABLED"]);
export const DEFAULT_TAGS = ["lsa lead", "google lsa", "ryze"] as const;
export const DEFAULT_SOURCE = "Google LSA";
/** Overlap with the previous run so a lead Google posts late isn't missed (same as the script: 1 hour). */
export const OVERLAP_MS = 60 * 60_000;

/** One local_services_lead as RyzeOS uses it. */
export type LsaLead = {
  id: string;
  resourceName: string;
  type: string; // PHONE_CALL | MESSAGE | BOOKING | COUPON | UNKNOWN
  status: string; // NEW | ACTIVE | BOOKED | DECLINED | EXPIRED | DISABLED | CONSUMER_DECLINED | WIPED_OUT | UNKNOWN
  category: string;
  service: string;
  name: string;
  phone: string;
  email: string;
  created: string; // "YYYY-MM-DD HH:MM:SS" in the Google Ads account's time zone
  charged: boolean;
  creditState: string; // CREDITED | PENDING | UNKNOWN | "" when Google sends none
  locale: string;
};

export type LsaConversation = {
  channel: string; // PHONE_CALL | MESSAGE | EMAIL | BOOKING …
  who: string; // CONSUMER | ADVERTISER
  when: string;
  durationS: number | null;
  recording: string | null;
  text: string | null;
};

// ── Queries ───────────────────────────────────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");
/** "YYYY-MM-DD HH:MM:SS" for `d` as a wall-clock time in `timeZone` (e.g. America/Phoenix). */
export function gaqlDateTime(d: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${pad(Number(parts.hour) % 24)}:${parts.minute}:${parts.second}`;
}

export function leadsQuery(since: Date, timeZone: string) {
  return `SELECT
  local_services_lead.id,
  local_services_lead.resource_name,
  local_services_lead.lead_type,
  local_services_lead.lead_status,
  local_services_lead.category_id,
  local_services_lead.service_id,
  local_services_lead.contact_details.consumer_name,
  local_services_lead.contact_details.phone_number,
  local_services_lead.contact_details.email,
  local_services_lead.creation_date_time,
  local_services_lead.lead_charged,
  local_services_lead.credit_details.credit_state,
  local_services_lead.locale
FROM local_services_lead
WHERE local_services_lead.creation_date_time >= '${gaqlDateTime(since, timeZone)}'
ORDER BY local_services_lead.creation_date_time ASC`;
}

const RESOURCE = /^customers\/\d+\/localServicesLeads\/\d+$/;
/** Null when there's nothing to ask for. Resource names that don't look like Google's are dropped, never quoted into the query. */
export function conversationsQuery(resourceNames: string[]) {
  const ok = [...new Set(resourceNames.filter((r) => RESOURCE.test(r)))];
  if (!ok.length) return null;
  return `SELECT
  local_services_lead_conversation.lead,
  local_services_lead_conversation.conversation_channel,
  local_services_lead_conversation.participant_type,
  local_services_lead_conversation.event_date_time,
  local_services_lead_conversation.phone_call_details.call_duration_millis,
  local_services_lead_conversation.phone_call_details.call_recording_url,
  local_services_lead_conversation.message_details.text
FROM local_services_lead_conversation
WHERE local_services_lead_conversation.lead IN (${ok.map((r) => `'${r}'`).join(", ")})`;
}

// ── Google Ads REST rows → LsaLead / LsaConversation ─────────────────────────────────────────────────────────────
// The REST API (googleAds:search / searchStream) returns camelCase JSON; int64 values come as strings.

type Obj = Record<string, unknown>;
const o = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const s = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");

export function parseLeadRow(row: unknown): LsaLead | null {
  const l = o(o(row).localServicesLead);
  const id = s(l.id);
  if (!id) return null;
  const c = o(l.contactDetails);
  return {
    id,
    resourceName: s(l.resourceName),
    type: s(l.leadType) || "UNKNOWN",
    status: s(l.leadStatus) || "UNKNOWN",
    category: s(l.categoryId),
    service: s(l.serviceId),
    name: s(c.consumerName),
    phone: s(c.phoneNumber),
    email: s(c.email),
    created: s(l.creationDateTime),
    charged: l.leadCharged === true || l.leadCharged === "true",
    creditState: s(o(l.creditDetails).creditState),
    locale: s(l.locale),
  };
}

export function parseConversationRows(rows: unknown[]): Map<string, LsaConversation[]> {
  const out = new Map<string, LsaConversation[]>();
  for (const row of rows) {
    const c = o(o(row).localServicesLeadConversation);
    const lead = s(c.lead);
    if (!lead) continue;
    const call = o(c.phoneCallDetails);
    const ms = Number(s(call.callDurationMillis) || 0);
    const list = out.get(lead) ?? [];
    list.push({
      channel: s(c.conversationChannel),
      who: s(c.participantType),
      when: s(c.eventDateTime),
      durationS: Math.trunc(ms / 1000) || null,
      recording: s(call.callRecordingUrl) || null,
      text: s(o(c.messageDetails).text) || null,
    });
    out.set(lead, list);
  }
  return out;
}

// ── Contact / note / opportunity ─────────────────────────────────────────────────────────────────────────────

/** Same as the script: 10 digits → +1…, otherwise + and the digits. */
export function normalizePhone(p: string | null | undefined) {
  if (!p) return null;
  const us = e164(p);
  if (us) return us;
  const d = p.replace(/\D/g, "");
  return d ? `+${d}` : null;
}

/** Python's str.title(): capital after anything that isn't a letter, lower case otherwise. */
export function titleCase(v: string) {
  return v.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

export function splitName(full: string) {
  const parts = (full || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { first: "", last: "" };
  return { first: titleCase(parts[0]), last: titleCase(parts.slice(1).join(" ")) };
}

/** "lsa phone call", "lsa message", "lsa booking"… (the script's per-type tag). */
export const typeTag = (type: string) => `lsa ${type.replace(/_/g, " ").toLowerCase()}`;

export type SyncConfig = { locationId: string; tags: readonly string[]; source: string; pipelineId?: string | null; stageId?: string | null };

export type SkipReason = "status" | "no_contact" | "already_synced";
export function skipReason(lead: LsaLead): SkipReason | null {
  if (SKIP_STATUSES.has(lead.status)) return "status";
  if (!normalizePhone(lead.phone) && !lead.email) return "no_contact";
  return null;
}

/**
 * Body for POST /contacts/upsert. No tags (upsert would replace all of an existing contact's tags) and no placeholder
 * name (it would overwrite a real one if the contact turned out to exist). Tags go on separately via tagsFor().
 */
export function buildContact(lead: LsaLead, cfg: SyncConfig) {
  const { first, last } = splitName(lead.name);
  const phone = normalizePhone(lead.phone);
  return {
    locationId: cfg.locationId,
    ...(first ? { firstName: first } : {}),
    ...(last ? { lastName: last } : {}),
    source: cfg.source,
    ...(phone ? { phone } : {}),
    ...(lead.email ? { email: lead.email } : {}),
  };
}

/** The script's tags, unchanged (GoHighLevel workflows trigger on them): "lsa lead", "google lsa", "ryze" + "lsa <type>". */
export const tagsFor = (lead: LsaLead, cfg: SyncConfig) => [...cfg.tags, typeTag(lead.type)];

const CREDIT_WORDS: Record<string, string> = { CREDITED: "Credited back", PENDING: "Credit pending" };

export function buildNote(lead: LsaLead, convos: LsaConversation[]) {
  const lines = [
    "📍 Google Local Services lead",
    `Type: ${titleCase(lead.type.replace(/_/g, " "))}`,
    `Received: ${lead.created}`,
    `Category: ${lead.category || "-"}  |  Service: ${lead.service || "-"}`,
    `Charged by Google: ${lead.charged ? "Yes" : "No"}`,
    ...(CREDIT_WORDS[lead.creditState] ? [`Google credit: ${CREDIT_WORDS[lead.creditState]}`] : []),
    `LSA lead ID: ${lead.id}`,
  ];
  for (const c of [...convos].sort((a, b) => a.when.localeCompare(b.when))) {
    if (c.channel === "PHONE_CALL") {
      lines.push(`\n📞 Call ${c.when} (${c.durationS ? `${c.durationS}s` : "missed/unknown"})`);
      if (c.recording) lines.push(`Recording: ${c.recording}`);
    } else if (c.text) {
      lines.push(`\n💬 ${c.who === "CONSUMER" ? "Customer" : "Business"} ${c.when}: ${c.text}`);
    }
  }
  return lines.join("\n");
}

export function buildOpportunity(lead: LsaLead, contactId: string, cfg: SyncConfig) {
  if (!cfg.pipelineId || !cfg.stageId) return null;
  const { first, last } = splitName(lead.name);
  return {
    locationId: cfg.locationId,
    pipelineId: cfg.pipelineId,
    pipelineStageId: cfg.stageId,
    contactId,
    name: `${`${first} ${last}`.trim() || "LSA lead"} - LSA`,
    status: "open",
    source: cfg.source,
  };
}

/** Where the next run starts: a backfill of N days, or the last good run minus the overlap, or (first run) just the overlap. */
export function sinceFor(now: Date, lastRun: Date | null, days?: number | null) {
  if (days && days > 0) return new Date(now.getTime() - days * 86_400_000);
  if (lastRun) return new Date(lastRun.getTime() - OVERLAP_MS);
  // First run: no backfill (the script looked back 2 days). Older leads already reached GoHighLevel the existing way;
  // a backfill has to be asked for on purpose with `days`.
  return new Date(now.getTime() - OVERLAP_MS);
}

/** Minutes of offset between UTC and `timeZone` at instant `d` (e.g. -420 for America/Phoenix). */
function tzOffsetMin(d: Date, timeZone: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return Math.round((asUtc - d.getTime()) / 60_000);
}
/** Google's "YYYY-MM-DD HH:MM:SS" (account time zone) → the real instant. Null if it doesn't parse. */
export function parseAccountTime(v: string, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(v.trim());
  if (!m) return null;
  const wall = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  let t = wall - tzOffsetMin(new Date(wall), timeZone) * 60_000;
  t = wall - tzOffsetMin(new Date(t), timeZone) * 60_000; // second pass settles daylight-saving edges
  return new Date(t);
}

/** Last 10 digits, for matching an LSA lead to a RyzeOS customer when the GoHighLevel contact id isn't linked. */
export const phoneKey = (p: string | null | undefined) => {
  const d = (p ?? "").replace(/\D/g, "").slice(-10);
  return d.length === 10 ? d : null;
};
