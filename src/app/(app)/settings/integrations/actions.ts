"use server";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { sendText } from "@/lib/texting";
import { renderEmail, sendEmail } from "@/lib/email";
import { syncProject } from "@/lib/arcsite";
import { pushUpcomingToSiro } from "@/lib/siro";
import { setSetting } from "@/lib/settings";
import { INTEGRATIONS, isIntegrationId, setIntegrationState } from "@/lib/integration-switch";

/** The Integrations screen shows private webhook links and keys in full, so only the Owner can use it (CFO review, 2026-12-04). */
async function requireOwner() {
  const s = await requireAccess("settings", "edit");
  if (s.user.role.key !== "owner") redirect("/settings");
  return s;
}

/** Owner only: switch an integration on or off, or remove it from RyzeOS (off + hidden + its saved settings cleared). */
export async function integrationSwitchAction(f: FormData) {
  const { user } = await requireOwner();
  const back = (q: string) => redirect(`/settings/integrations?${q}`);
  if (user.role.key !== "owner") back(`error=${encodeURIComponent("Only the Owner can switch integrations on or off.")}`);
  const id = String(f.get("id") ?? ""), to = String(f.get("to") ?? "");
  if (!isIntegrationId(id) || !["on", "off", "removed"].includes(to)) back(`error=${encodeURIComponent("Unknown integration.")}`);
  const key = id as keyof typeof INTEGRATIONS, name = INTEGRATIONS[key].name;
  // Removing QuickBooks also cancels the sign-in at Intuit (its saved sign-in is cleared below with its other settings).
  if (key === "quickbooks" && to === "removed") await (await import("@/lib/quickbooks")).qboDisconnect().catch(() => null);
  // Removing Google Ads also cancels the sign-in at Google. The spend and LSA leads already pulled stay.
  if (key === "googleads" && to === "removed") await (await import("@/lib/google-ads")).adsDisconnect().catch(() => null);
  await setIntegrationState(key, to === "on" ? null : (to as "off" | "removed"), user.id);
  // Google busy times can't be kept up to date while it's off, so they stop blocking slots (read again when it's back on).
  if (key === "googlecalendar" && to !== "on") await db.timeOff.deleteMany({ where: { source: "google" } });
  await audit(user.id, "integration", key, to === "on" ? "switch_on" : to === "off" ? "switch_off" : "remove");
  back(`ok=${encodeURIComponent(to === "on" ? `${name} is switched on.` : to === "off" ? `${name} is switched off. Nothing was deleted; switch it back on any time.` : `${name} was removed from RyzeOS.`)}${to === "removed" ? "" : `#${key}`}`);
}

export async function goodleapCategoryAction(f: FormData) {
  const { user } = await requireOwner();
  await setSetting("goodleap.categoryId", String(f.get("categoryId") ?? ""), user.id);
  redirect(`/settings/integrations?ok=${encodeURIComponent("GoodLeap install category saved.")}`);
}

export async function testTextAction(f: FormData) {
  const { user } = await requireOwner();
  const to = String(f.get("to") ?? "");
  let q: string;
  try {
    await sendText(to, "Test from RyzeOS: texting is connected. 👍");
    await audit(user.id, "integration", "highlevel", "test_text");
    q = `ok=${encodeURIComponent("Test text sent. Check your phone.")}`;
  } catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  redirect(`/settings/integrations?${q}`);
}

export async function arcsitePullAction(f: FormData) {
  const { user } = await requireOwner();
  const raw = String(f.get("project") ?? "").trim();
  // Accept a bare ID or a pasted ArcSite link that ends in the project ID.
  const id = raw.match(/(\d{6,})\/?(?:[?#].*)?$/)?.[1] ?? raw;
  let q: string;
  try {
    if (!id) throw new Error("Paste the ArcSite project ID.");
    const res = await syncProject(id);
    await audit(user.id, "integration", "arcsite", "pull_project", { projectId: id });
    const done = res.find((r) => "quoteId" in r && r.quoteId);
    if (!done) throw new Error(res.map((r) => ("skipped" in r ? r.skipped : "")).filter(Boolean)[0] ?? "Nothing to pull.");
    redirect(`/quotes/${done.quoteId}`);
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    q = `error=${encodeURIComponent((e as Error).message)}`;
  }
  redirect(`/settings/integrations?${q}`);
}

export async function siroPushUpcomingAction() {
  const { user } = await requireOwner();
  let q: string;
  try {
    const r = await pushUpcomingToSiro();
    await audit(user.id, "integration", "siro", "push_upcoming", { sent: r.sent, total: r.total });
    q = r.errors.length ? `error=${encodeURIComponent(`Sent ${r.sent} of ${r.total}. Siro said: ${r.errors[0]}`)}` : `ok=${encodeURIComponent(`Sent ${r.sent} upcoming appointment${r.sent === 1 ? "" : "s"} to Siro.`)}`;
  } catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  redirect(`/settings/integrations?${q}`);
}

export async function arcsiteOwnerAction(f: FormData) {
  const { user } = await requireOwner();
  await setSetting("arcsite.projectOwner", String(f.get("owner") ?? "").trim(), user.id);
  redirect(`/settings/integrations?ok=${encodeURIComponent("ArcSite settings saved.")}`);
}

export async function siroConnectionAction(f: FormData) {
  const { user } = await requireOwner();
  const id = String(f.get("connectionId") ?? "").trim().slice(0, 200);
  await setSetting("siro.integrationConnectionId", id, user.id);
  await audit(user.id, "integration", "siro", "connection_id", { set: !!id });
  redirect(`/settings/integrations?ok=${encodeURIComponent(id ? "Siro integration connection ID saved." : "Siro integration connection ID cleared.")}#siro`);
}

export async function testEmailAction(f: FormData) {
  const { user } = await requireOwner();
  const to = String(f.get("to") ?? "").trim();
  let q: string;
  try {
    const { html, text } = renderEmail({ greeting: "Hi,", paragraphs: ["This is a test from RyzeOS. Customer email is connected, and this is what customers will see."],
      button: { label: "Open RyzeOS", url: process.env.URL ?? "https://ryzeos.net" } });
    await sendEmail({ to, subject: "Test email from RyzeOS", html, text, replyTo: user.email });
    await audit(user.id, "integration", "email", "test_email");
    q = `ok=${encodeURIComponent(`Test email sent to ${to}. Check that inbox (and the spam folder).`)}`;
  } catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  redirect(`/settings/integrations?${q}`);
}

const qboBack = (q: string): never => redirect(`/settings/integrations?${q}#quickbooks`);

/** QuickBooks: start date, what to send, and which QuickBooks item/accounts to use. */
export async function quickbooksConfigAction(f: FormData) {
  const { user } = await requireOwner();
  if (user.role.key !== "owner") qboBack(`error=${encodeURIComponent("Only the Owner can change the QuickBooks settings.")}`);
  const { getQboConfig, saveQboConfig, qboConfigProblems } = await import("@/lib/quickbooks");
  const s = (k: string) => String(f.get(k) ?? "").trim();
  const cur = await getQboConfig();
  const startDate = s("startDate");
  if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) qboBack(`error=${encodeURIComponent("Pick a start date.")}`);
  const next = { ...cur, startDate, sales: f.has("sales"), bills: f.has("bills"), subPay: f.has("subPay"), commissions: f.has("commissions"),
    incomeItemId: s("incomeItemId"), depositAccountId: s("depositAccountId"), materialsAccountId: s("materialsAccountId"), subPayAccountId: s("subPayAccountId"), commissionAccountId: s("commissionAccountId") };
  await saveQboConfig(next, user.id);
  await audit(user.id, "integration", "quickbooks", "settings", next);
  const missing = qboConfigProblems(next);
  qboBack(missing.length ? `error=${encodeURIComponent(`Saved. Still needed before anything is sent: ${missing.join(", ")}.`)}` : `ok=${encodeURIComponent("QuickBooks settings saved. Press Sync now, or wait up to 15 minutes.")}`);
}

export async function quickbooksSyncAction() {
  const { user } = await requireOwner();
  const { syncQuickBooks } = await import("@/lib/quickbooks");
  const r = await syncQuickBooks(22_000);
  await audit(user.id, "integration", "quickbooks", "sync_now", r);
  if (r.error) qboBack(`error=${encodeURIComponent(r.error)}`);
  const n = r.sent + r.updated;
  qboBack(`${r.failed ? "error" : "ok"}=${encodeURIComponent(`${n ? `Sent ${r.sent} new and ${r.updated} changed record${r.sent + r.updated === 1 ? "" : "s"} to QuickBooks.` : "QuickBooks was already up to date."}${r.failed ? ` ${r.failed} couldn't be sent; see "Needs attention" below.` : ""}${r.more ? " More to go: press Sync now again (or it carries on by itself within 15 minutes)." : ""}`)}`);
}

export async function quickbooksDisconnectAction() {
  const { user } = await requireOwner();
  if (user.role.key !== "owner") qboBack(`error=${encodeURIComponent("Only the Owner can disconnect QuickBooks.")}`);
  const { qboDisconnect } = await import("@/lib/quickbooks");
  await qboDisconnect();
  await audit(user.id, "integration", "quickbooks", "disconnect");
  qboBack(`ok=${encodeURIComponent("QuickBooks disconnected. Nothing in QuickBooks was changed.")}`);
}

/** "Check HighLevel for missed leads": add the picked HighLevel contacts as New leads (each with the source picked on its row). */
export async function ghlAddLeadsAction(f: FormData) {
  const { user } = await requireOwner();
  const { ghlContact } = await import("@/lib/highlevel");
  const { addGhlLead, madeByRyzeos } = await import("@/lib/highlevel-leads");
  const ids = f.getAll("id").map(String).filter(Boolean).slice(0, 300);
  let added = 0, repeat = 0;
  const failed: string[] = [];
  for (const id of ids) {
    try {
      const c = await ghlContact(id);
      if (!c || madeByRyzeos(c as Record<string, unknown>)) continue;
      const res = await addGhlLead(c as Record<string, unknown>, { via: "check", userId: user.id, source: String(f.get(`source:${id}`) ?? "") || undefined });
      if (res.duplicate) repeat++; else added++;
    } catch (e) { failed.push((e as Error).message); }
  }
  const msg = [`${added} lead${added === 1 ? "" : "s"} added to New leads.`, repeat ? `${repeat} already had an open deal (noted on it).` : "", failed.length ? `${failed.length} couldn't be added: ${failed[0]}` : ""].filter(Boolean).join(" ");
  redirect(`/settings/integrations?${failed.length && !added ? "error" : "ok"}=${encodeURIComponent(msg)}&ghlcheck=1#highlevel`);
}

// ───────────── Google Ads + LSA (read only) ─────────────

const adsBack = (q: string): never => redirect(`/settings/integrations?${q}#googleads`);

/** Which Google Ads account to read, and the manager account when access comes through one. */
export async function googleAdsAccountAction(f: FormData) {
  const { user } = await requireOwner();
  const { normCustomerId } = await import("@/lib/google-ads-core");
  const { saveAdsAccount, syncGoogleAds } = await import("@/lib/google-ads");
  const id = normCustomerId(String(f.get("customerId") ?? "")), mgrRaw = String(f.get("loginCustomerId") ?? "").trim();
  if (!id) adsBack(`error=${encodeURIComponent("Type the 10-digit Google Ads customer ID (like 123-456-7890).")}`);
  if (mgrRaw && !normCustomerId(mgrRaw)) adsBack(`error=${encodeURIComponent("The manager account ID must be 10 digits too, or left blank.")}`);
  const cfg = await saveAdsAccount(id, mgrRaw, user.id);
  await audit(user.id, "integration", "googleads", "account", { customerId: cfg.customerId, loginCustomerId: cfg.loginCustomerId || null });
  const run = await syncGoogleAds();
  adsBack(run.ok ? `ok=${encodeURIComponent(`Saved. Pulled $${(run.spendTotal ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })} spend and ${run.lsaLeads ?? 0} LSA leads from the last 30 days.`)}`
    : `error=${encodeURIComponent(`Saved, but the pull didn't work: ${run.error}`)}`);
}

export async function googleAdsSyncAction() {
  const { user } = await requireOwner();
  const { syncGoogleAds } = await import("@/lib/google-ads");
  const run = await syncGoogleAds();
  await audit(user.id, "integration", "googleads", "sync_now", { ok: run.ok, error: run.error ?? null, spendRows: run.spendRows ?? 0, lsaLeads: run.lsaLeads ?? 0 });
  adsBack(run.ok ? `ok=${encodeURIComponent(`Google Ads is up to date: $${(run.spendTotal ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })} spend and ${run.lsaLeads ?? 0} LSA leads in the last 30 days.${run.lsaError ? ` LSA leads couldn't be read: ${run.lsaError}` : ""}`)}`
    : `error=${encodeURIComponent(run.error ?? "The pull didn't work.")}`);
}

export async function googleAdsDisconnectAction() {
  const { user } = await requireOwner();
  const { adsDisconnect } = await import("@/lib/google-ads");
  await adsDisconnect();
  await audit(user.id, "integration", "googleads", "disconnect");
  adsBack(`ok=${encodeURIComponent("Google Ads disconnected. Nothing in Google Ads was changed, and the spend and leads already pulled stay in RyzeOS.")}`);
}

// ───────────── LSA leads → GoHighLevel (off by default) ─────────────

const lsaBack = (q: string): never => redirect(`/settings/integrations?${q}#lsaghl`);

/** Owner: the review-check switch. Alone it does nothing: LSA_GHL_SYNC_ENABLED must be true too, and nothing is scheduled. */
export async function lsaGhlConfigAction(f: FormData) {
  const { user } = await requireOwner();
  const { saveLsaGhlConfig, lsaGhlStatus } = await import("@/lib/lsa-ghl/server");
  const cfg = await saveLsaGhlConfig({ enabled: f.get("enabled") === "on" }, user.id);
  await audit(user.id, "integration", "lsaghl", "config", cfg);
  const st = await lsaGhlStatus();
  lsaBack(`ok=${encodeURIComponent(st.live ? "Saved. The LSA check is on (review only). Press Check now to run it; nothing is scheduled." : `Saved. Still off until: ${st.missing.join(", ")}.`)}`);
}

/**
 * Owner: a person's decision on one LSA review item. Writes only the LsaGhlSync row in RyzeOS (status and/or the
 * person's note); nothing is sent to Google or GoHighLevel. "Check again" only asks the next read-only check to look it up.
 */
export async function lsaGhlReviewAction(f: FormData) {
  const { user } = await requireOwner();
  const { lsaGhlReview } = await import("@/lib/lsa-ghl/server");
  const id = String(f.get("lsaLeadId") ?? "");
  const op = String(f.get("op") ?? "");
  if (!/^\d+$/.test(id)) lsaBack(`error=${encodeURIComponent("Unknown lead.")}`);
  if (op !== "resolve" && op !== "note" && op !== "recheck") lsaBack(`error=${encodeURIComponent("Unknown action.")}`);
  const r = await lsaGhlReview({ op: op as "resolve" | "note" | "recheck", lsaLeadId: id, pageAccount: String(f.get("account") ?? ""), seenVersion: String(f.get("version") ?? ""), note: String(f.get("note") ?? ""), userId: user.id });
  await audit(user.id, "integration", "lsaghl", `review_${op}`, { lsaLeadId: id, ok: r.ok });
  lsaBack(r.ok ? `ok=${encodeURIComponent(op === "resolve" ? `LSA lead ${id} marked done.` : op === "recheck" ? `LSA lead ${id} will be looked up again on the next check (read only).` : `Note saved on LSA lead ${id}.`)}`
    : `error=${encodeURIComponent(r.error)}`);
}

/** A Check now run must finish inside one request (Netlify function time limit); leads past it wait for the next check. */
const CHECK_NOW_BUDGET_MS = 18_000;
/**
 * Owner-only real review run: reads Google and looks each lead up in GoHighLevel and RyzeOS, records the results, writes
 * nothing to GoHighLevel (WRITE_MODE "off"). Refused unless every switch is on (env flag, Owner switch, Google account,
 * GoHighLevel keys). There is no schedule: it only runs when the Owner presses the button.
 */
export async function lsaGhlCheckNowAction() {
  const { user } = await requireOwner();
  const { runLsaGhlSync } = await import("@/lib/lsa-ghl/server");
  const r = await runLsaGhlSync({ dryRun: false, userId: user.id, budgetMs: CHECK_NOW_BUDGET_MS, maxLeads: 15 });
  await audit(user.id, "integration", "lsaghl", "check_now", "error" in r ? { error: r.error }
    : { found: r.found, inGhl: r.inGhl, missing: r.missing, review: r.review, failed: r.failed, deferred: r.deferred, locked: r.locked });
  if ("error" in r) lsaBack(`error=${encodeURIComponent(r.error)}`);
  else if (r.locked) lsaBack(`error=${encodeURIComponent("Another check is running. Try again in a few minutes.")}`);
  else lsaBack(`ok=${encodeURIComponent(`Checked (nothing written to GoHighLevel): ${r.found} LSA leads found, ${r.inGhl} already in GoHighLevel, ${r.missing} not in GoHighLevel, ${r.review} need review, ${r.skipped} skipped, ${r.already} already handled, ${r.deferred} wait for the next check, ${r.failed} couldn't be checked.`)}`);
}

/** Owner: reads the last 7 days of LSA leads from Google and counts what would be checked. Calls nothing in GoHighLevel, saves nothing but the summary. */
export async function lsaGhlPreviewAction() {
  const { user } = await requireOwner();
  const { runLsaGhlSync } = await import("@/lib/lsa-ghl/server");
  const r = await runLsaGhlSync({ dryRun: true, days: 7, userId: user.id });
  await audit(user.id, "integration", "lsaghl", "preview", "error" in r ? { error: r.error } : { found: r.found, wouldSend: r.previews.length, skipped: r.skipped, already: r.already });
  lsaBack("error" in r ? `error=${encodeURIComponent(r.error)}`
    : `ok=${encodeURIComponent(`Preview (nothing sent): ${r.found} LSA leads in the last 7 days, ${r.previews.length} would be checked against GoHighLevel (review only, nothing is written there), ${r.skipped} skipped (wiped out, disabled or no phone/email), ${r.deferred} too new or over the limit, ${r.already} already handled.`)}`);
}

// ───────────── Meta ad spend (read only, review branch) ─────────────

const metaBack = (q: string): never => redirect(`/settings/integrations?${q}#metaads`);
const metaMoney = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Owner picks which Meta ad account to read, from the list the token can see. Never picked automatically. */
export async function metaAdsAccountAction(f: FormData) {
  const { user } = await requireOwner();
  const { saveMetaAccount } = await import("@/lib/meta-ads");
  let cfg;
  try { cfg = await saveMetaAccount(String(f.get("accountId") ?? ""), user.id); }
  catch (e) { metaBack(`metaaccounts=1&error=${encodeURIComponent((e as Error).message)}`); }
  await audit(user.id, "integration", "metaads", "account", { accountId: cfg!.accountId });
  metaBack(`ok=${encodeURIComponent(`Saved: ${cfg!.accountName ?? cfg!.accountId}. Press Sync now to pull the last 30 days.`)}`);
}

export async function metaAdsSyncAction() {
  const { user } = await requireOwner();
  const { syncMetaAds } = await import("@/lib/meta-ads");
  const run = await syncMetaAds();
  await audit(user.id, "integration", "metaads", "sync_now", { ok: run.ok, error: run.error ?? null, spendRows: run.spendRows ?? 0 });
  metaBack(run.ok && !run.error ? `ok=${encodeURIComponent(`Pulled ${metaMoney(run.spendTotal ?? 0)} Meta spend, ${run.from} to ${run.to}${run.dayBasis ? " (Arizona days)" : ""}. ${run.confirmed ?? 0} of ${(run.confirmed ?? 0) + (run.noTotal ?? 0) + (run.mismatch ?? 0) + (run.incomplete ?? 0)} days confirmed by Meta's account total${(run.noTotal ?? 0) + (run.mismatch ?? 0) + (run.incomplete ?? 0) ? "; the others stay on typed spend" : ""}.`)}`
    : `error=${encodeURIComponent(/Nothing was (changed|saved|read)/i.test(run.error ?? "") ? run.error! : `Nothing was changed: ${run.error ?? "the pull didn't work."}`)}`);
}

/** Owner says which RyzeOS lead source Meta spend belongs to. Until one is picked, Meta spend isn't used in reports. */
export async function metaAdsLeadSourceAction(f: FormData) {
  const { user } = await requireOwner();
  const { saveMetaLeadSource } = await import("@/lib/meta-ads");
  let cfg;
  try { cfg = await saveMetaLeadSource(String(f.get("leadSourceId") ?? ""), user.id); }
  catch (e) { metaBack(`error=${encodeURIComponent((e as Error).message)}`); }
  await audit(user.id, "integration", "metaads", "lead_source", { leadSourceId: cfg!.leadSourceId ?? null });
  metaBack(`ok=${encodeURIComponent(cfg!.leadSourceId ? "Saved. Meta spend now counts for that lead source in Reports (for fully confirmed months)." : "Saved. Meta spend isn't used in Reports until a lead source is picked.")}`);
}
