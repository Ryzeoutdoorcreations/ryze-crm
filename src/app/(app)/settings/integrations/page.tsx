import type { ReactNode } from "react";
import { requireAccess } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ghlAddLeadsAction, arcsiteOwnerAction, arcsitePullAction, siroConnectionAction, goodleapCategoryAction, googleAdsAccountAction, googleAdsDisconnectAction, googleAdsSyncAction, integrationSwitchAction, lsaGhlCheckNowAction, lsaGhlConfigAction, lsaGhlPreviewAction, lsaGhlReviewAction, metaAdsAccountAction, metaAdsLeadSourceAction, metaAdsSyncAction, quickbooksConfigAction, quickbooksDisconnectAction, quickbooksSyncAction, siroPushUpcomingAction, testEmailAction, testTextAction } from "./actions";
import { qboStatus } from "@/lib/quickbooks";
import { gcalConnections, gcalKeysSet, gcalRedirectUri } from "@/lib/google-calendar";
import { adsRedirectUri, adsStatus } from "@/lib/google-ads";
import { lsaGhlReviewList, lsaGhlStatus } from "@/lib/lsa-ghl/server";
import { showCustomerId } from "@/lib/google-ads-core";
import { listMetaAdAccounts, metaStatus } from "@/lib/meta-ads";
import type { MetaAccount } from "@/lib/meta-ads-core";
import { emailStatus } from "@/lib/email";
import { goodleapStatus } from "@/lib/goodleap";
import { stripeSite, stripeStatus } from "@/lib/stripe";
import { patriotHookKey, patriotStatus } from "@/lib/patriot";
import { headers } from "next/headers";
import { getSetting } from "@/lib/settings";
import { siroStatus } from "@/lib/siro";
import { dailyStatus } from "@/lib/daily";
import { parseUserMap } from "@/lib/siro-match";
import { db } from "@/lib/db";
import { arcsiteStatus } from "@/lib/arcsite";
import { ghlStatus } from "@/lib/highlevel";
import { highlevelKey, textSyncStatus } from "@/lib/customer-texts";
import { LEAD_SOURCES, lastGhlLead, missedGhlLeads, type MissedLead } from "@/lib/highlevel-leads";
import { CopyLink } from "@/components/copy-link";
import { WEBSITE_LEAD_LAST, websiteLeadKey, type WebsiteLeadLast } from "@/lib/website-leads";
import { apnsReady, apnsReasonText } from "@/lib/apns";
import { LAST_APP_PUSH, type LastAppPush } from "@/lib/push";
import { INTEGRATIONS, integrationStates, type IntegrationId, type IntegrationState } from "@/lib/integration-switch";

export const dynamic = "force-dynamic";
// Netlify sets URL to the primary domain, so webhook addresses follow a domain change.
const SITE = process.env.URL ?? "https://ryzecrm.netlify.app";

const dot = (ok: boolean | null) => <span className={`inline-block h-2.5 w-2.5 rounded-full ${ok === null ? "bg-slate-300" : ok ? "bg-green-500" : "bg-red-500"}`} />;
const envSet = (id: IntegrationId) => INTEGRATIONS[id].env.filter((k) => !!process.env[k]?.trim());

/** What switching each one off does, shown in the "Switch off?" pop-up and on the card while it's off. */
const OFF_NOTES: Record<IntegrationId, string> = {
  email: "RyzeOS stops sending email: no quote, contract or invoice emails, no automatic customer emails, no welcome or alert emails. Reps are told to share links themselves.",
  patriot: "The Pay online buttons stop using the card gateway. If Stripe's keys are set and Stripe is on, they use Stripe instead; otherwise they're hidden. Saved cards can't be charged, and refunds aren't checked until it's back on.",
  stripe: "RyzeOS stops offering Stripe for Pay online. Payments already made in Stripe are still recorded if Stripe tells us about them.",
  goodleap: "Quotes and contracts stop showing GoodLeap payment options, applications can't be sent, and loan statuses stop updating. Loans already linked stay on the job.",
  arcsite: "Designs saved in ArcSite stop becoming quotes (ArcSite's messages are ignored), and new appointments aren't sent to ArcSite. Old quotes stay. You can pull a project in later.",
  siro: "Appointments stop going to Siro, the Start recording button is hidden, and new recordings from Siro are ignored. Old recordings stay.",
  daily: "Nobody can start or join a video meeting. Meetings already on the calendar stay, and so do past recaps. Transcripts already saved can still be read.",
  quickbooks: "Nothing new is sent to QuickBooks until it's back on. Everything already in QuickBooks stays as it is. When it's switched back on, whatever was missed is sent then.",
  googlecalendar: "Staff Google Calendars stop syncing: nothing new goes to Google, and Google busy times stop blocking RyzeOS. Everyone stays connected, and it catches up when it's back on.",
  googleads: "RyzeOS stops reading Google Ads spend and LSA leads each night. You stay connected, the numbers already pulled stay, and it catches up on the last 30 days when it's back on.",
  metaads: "RyzeOS stops reading Meta ad spend. The spend already pulled stays; reports use the typed spend for any month that then has missing days.",
  highlevel: "RyzeOS stops sending and reading texts through HighLevel. New leads from the HighLevel lead link still come in, so no leads are lost. Replies that come in while it's off show up once it's back on.",
};

function Switch({ id, on, owner, title }: { id: IntegrationId; on: boolean; owner: boolean; title: ReactNode }) {
  const knob = (state: boolean) => (
    <span className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${state ? "bg-green-500" : "bg-slate-300"}`}>
      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${state ? "translate-x-6" : "translate-x-1"}`} /></span>);
  if (!owner) return <span className="flex items-center gap-1.5 text-xs text-slate-500">{knob(on)}{on ? "On" : "Off"}</span>;
  if (!on) return (
    <form action={integrationSwitchAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="on" />
      <button role="switch" aria-checked="false" aria-label={`Switch ${INTEGRATIONS[id].name} on`} data-testid={`switch-${id}`} className="flex items-center gap-1.5 text-xs font-medium text-slate-600">{knob(false)}Off</button></form>);
  return (
    <details className="confirm-pop">
      <summary role="switch" aria-checked="true" aria-label={`Switch ${INTEGRATIONS[id].name} off`} data-testid={`switch-${id}`} className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">{knob(true)}On</summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
        <p className="text-base font-semibold text-slate-900">Switch off {title}?</p>
        <p className="text-slate-600">{OFF_NOTES[id]}</p>
        <p className="text-slate-600">Nothing is deleted. Switch it back on any time and it picks up where it left off.</p>
        <form action={integrationSwitchAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="off" />
          <button className="w-full rounded-xl bg-slate-900 px-4 py-3 font-semibold text-white" data-testid={`switch-${id}-yes`}>Yes, switch it off</button></form>
      </div>
    </details>);
}

function RemoveButton({ id, title }: { id: IntegrationId; title: ReactNode }) {
  const keys = envSet(id), settings = INTEGRATIONS[id].settings;
  return (
    <details className="confirm-pop">
      <summary className="cursor-pointer text-xs font-medium text-red-700 hover:underline" data-testid={`remove-${id}`}>Remove</summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
        <p className="text-base font-semibold text-slate-900">Remove {title} from RyzeOS?</p>
        <p className="text-slate-600">It&apos;s switched off and its card moves to &quot;Removed&quot; at the bottom of this page{settings.length ? ", and the settings you saved on it here are cleared" : ""}. Customers, quotes, payments and history already in RyzeOS stay.</p>
        {keys.length > 0 && <p className="text-slate-600">Its keys live in Netlify, which RyzeOS can&apos;t delete. To remove it completely, also delete {keys.map((k, i) => <span key={k}>{i ? ", " : ""}<code className="text-xs">{k}</code></span>)} in Netlify → Site configuration → Environment variables.</p>}
        <form action={integrationSwitchAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="removed" />
          <button className="w-full rounded-xl bg-red-600 px-4 py-3 font-semibold text-white" data-testid={`remove-${id}-yes`}>Yes, remove it</button></form>
      </div>
    </details>);
}

/** One integration's card: title, status, on/off switch and Remove (Owner only). Off shows a short note instead of the details. */
function IntegrationCard({ id, title, state, owner, status, children }: { id: IntegrationId; title: ReactNode; state?: IntegrationState; owner: boolean; status: () => ReactNode; children: () => ReactNode }) {
  if (state === "removed") return null;
  const on = !state;
  return (
    <section id={id} className={`scroll-mt-20 rounded-xl border p-5 space-y-3 ${on ? "bg-white border-slate-200" : "bg-slate-50 border-slate-200"}`}>
      <div className="space-y-1.5">
        <div className="flex items-start gap-3">
          <h2 className={`min-w-0 flex-1 pt-1 font-semibold ${on ? "text-slate-900" : "text-slate-500"}`}>{title}</h2>
          <Switch id={id} on={on} owner={owner} title={title} />
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-sm">{on ? status() : <>{dot(null)}Switched off</>}</span>
          {owner && <span className="ml-auto"><RemoveButton id={id} title={title} /></span>}
        </div>
      </div>
      {on ? children() : <p className="text-sm text-slate-600">{OFF_NOTES[id]}{owner ? " Tap the switch to turn it back on." : " Only the Owner can switch it back on."}</p>}
    </section>);
}

/** LSA leads → GoHighLevel (Nico's sync, ported), REVIEW MODE: reads only, writes nothing to GoHighLevel. Off by default. */
function LsaGhlSection({ s, review }: { s: Awaited<ReturnType<typeof lsaGhlStatus>>; review: Awaited<ReturnType<typeof lsaGhlReviewList>> }) {
  const az = (d: string | Date) => new Date(d).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" });
  const words: Record<string, string> = { needs_review: "Needs a look", missing_in_ghl: "Not in GoHighLevel", gave_up: "Gave up" };
  return (
    <div className="space-y-3 border-t border-slate-100 pt-3 text-sm" id="lsaghl" data-testid="lsaghl">
      <p className="font-medium text-slate-800">LSA leads → GoHighLevel check <span className={`ml-1 rounded-full px-2 py-0.5 text-xs ${s.live ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{s.live ? "On" : "Off"}</span> <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Review only</span></p>
      <p className="text-slate-600">Checks each Google LSA lead ({s.cfg.settleMinutes}+ minutes old) against GoHighLevel and RyzeOS and lists the ones that need a person: not in GoHighLevel, several GoHighLevel contacts with the same phone or email, phone and email on two different contacts, already a RyzeOS customer but not in GoHighLevel, or anything uncertain. It only reads. It never creates, tags or adds notes to GoHighLevel contacts, so it can&apos;t start a workflow or a text. Nothing runs on a schedule: it only checks when the Owner presses Check now.</p>
      {!s.live && <p className="text-amber-800">Still needed before it checks anything: {s.missing.join(" · ")}.</p>}
      <form action={lsaGhlConfigAction} className="space-y-2">
        <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={s.cfg.enabled} className="h-5 w-5" /> <span>Check LSA leads against GoHighLevel</span></label>
        <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
      </form>
      <p className="text-xs text-slate-600" data-testid="lsaghl-token">{s.ghlToken === "readonly" ? "GoHighLevel token: the check's own read-only token (GHL_LSA_READONLY_TOKEN)." : s.ghlToken === "texting" ? "GoHighLevel token: the texting token (GHL_TOKEN), which can also write. For a check that can't write even by mistake, add a separate GoHighLevel Private Integration token with only the contacts.readonly scope as GHL_LSA_READONLY_TOKEN in Netlify." : "GoHighLevel token: none set. The check needs a Private Integration token with the contacts.readonly scope (GHL_LSA_READONLY_TOKEN, or the texting token GHL_TOKEN) and GHL_LOCATION_ID."}</p>
      <form action={lsaGhlCheckNowAction}><button disabled={!s.live} className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-600" data-testid="lsaghl-check-now">Check now (looks up only, writes nothing)</button></form>
      {s.adsReady && <form action={lsaGhlPreviewAction}><button className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700" data-testid="lsaghl-preview">Preview last 7 days (reads Google only)</button></form>}
      <p className="text-xs text-slate-500">{([["in_ghl", "found in GoHighLevel"], ["missing_in_ghl", "not in GoHighLevel"], ["needs_review", "need a look"], ["resolved", "done"], ["skipped", "skipped"], ["failed", "failed (retrying)"], ["gave_up", "gave up"]] as const).map(([k, w]) => `${s.counts[k] ?? 0} ${w}`).join(" · ")}{s.last ? ` · last ${s.last.dryRun ? "preview" : "check"} ${az(s.last.at)}${s.last.error ? `: ${s.last.error}` : ""}` : ""}</p>
      {review.length > 0 && <ul className="space-y-2 text-xs text-slate-700" data-testid="lsaghl-review">
        {review.map((r) => <li key={r.lsaLeadId} className="space-y-1 rounded-md bg-amber-50 px-2 py-2" data-testid={`lsaghl-item-${r.lsaLeadId}`}>
          <p><b>{words[r.status] ?? r.status}</b> · LSA lead {r.lsaLeadId}{r.leadType ? ` (${r.leadType.replace(/_/g, " ").toLowerCase()})` : ""} · {r.reason ?? r.error ?? ""} · {az(r.updatedAt)}</p>
          {r.history.length > 0 && <ul className="space-y-0.5 text-slate-600" data-testid={`lsaghl-history-${r.lsaLeadId}`}>
            {r.history.map((h) => <li key={h.id}>{az(h.createdAt)} · {h.who} · {h.action === "resolve" ? "Done" : h.action === "recheck" ? "Check again" : "Note"}{h.note ? `: ${h.note}` : ""}</li>)}
          </ul>}
          <form action={lsaGhlReviewAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="lsaLeadId" value={r.lsaLeadId} />
            <input type="hidden" name="version" value={r.version} />
            <input type="hidden" name="account" value={r.account} />
            <input name="note" defaultValue={r.reviewNote ?? ""} placeholder="Note (what you found or did)" maxLength={500} className="w-full basis-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
            <button name="op" value="note" className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700">Save note</button>
            <button name="op" value="resolve" className="rounded-md bg-emerald-700 px-3 py-1.5 font-medium text-white">Done</button>
            {r.status !== "gave_up" && <button name="op" value="recheck" className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700">Check again</button>}
          </form>
        </li>)}
      </ul>}
      {s.accountId && <p className="text-xs text-slate-600" data-testid="lsaghl-coverage">{s.coverage ? `Checked for Google Ads account ${s.accountId}: LSA leads created ${az(s.coverage.from)} to ${az(s.coverage.to)}. Leads outside that range haven't been checked for this account.` : `Not checked yet for Google Ads account ${s.accountId}. Its first check only looks at the hour before it runs; older leads aren't checked unless a backfill is run on purpose.`}</p>}
      {s.otherAccounts > 0 && <p className="text-xs text-slate-500">{s.otherAccounts} lead{s.otherAccounts === 1 ? "" : "s"} from another Google Ads account {s.otherAccounts === 1 ? "is" : "are"} kept but not shown or counted here.</p>}
      {review.length > 0 && <p className="text-xs text-slate-500">Done and notes only change this list in RyzeOS; every one is kept in the history under the lead. If the lead changed since you opened this page, nothing is saved and you&apos;re asked to look again. Check again asks the next check to look the lead up again; it still only reads GoHighLevel, and a lead with earlier GoHighLevel activity on record comes back here.</p>}
    </div>
  );
}

/** Website lead link for the WordPress form (or Zapier): the developer adds a webhook that posts each form entry here. */
async function WebsiteLeadsCard() {
  const link = `${SITE}/api/public/leads?key=${websiteLeadKey()}`;
  const last = await db.setting.findUnique({ where: { key: WEBSITE_LEAD_LAST } }).then((r) => (r?.value ?? null) as WebsiteLeadLast | null).catch(() => null);
  return (
    <section id="website-leads" className="scroll-mt-20 space-y-3 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="font-semibold text-slate-900">Website leads (WordPress form)</h2>
      <p className="text-sm text-slate-600">Give this link to your website developer. They add a webhook to the website&apos;s contact form that sends each new entry here (POST, JSON or form fields). Each one becomes a New Lead with source Website, and setters get the new lead alert.</p>
      <div className="rounded-lg border border-slate-200 p-3">
        <div className="flex flex-wrap items-center gap-2"><b className="text-sm">Website lead link</b>
          <CopyLink text={link} label="Copy" className="ml-auto rounded-md bg-violet-700 px-3 py-1 text-sm font-medium text-white" /></div>
        <code className="mt-1 block break-all text-xs text-slate-600 select-all">{link}</code>
      </div>
      <p className="flex items-center gap-2 text-sm">{dot(last ? true : null)}{last
        ? <>Last lead from this link: <b>{last.name}</b> ({last.source}), {new Date(last.at).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</>
        : "No leads have come in from this link yet."}</p>
      <p className="text-xs text-slate-500">Keep this link private: anyone with it could send RyzeOS fake leads. Field names RyzeOS understands: name (or first_name + last_name), phone, email, address, city, zip, message, source, campaign.</p>
    </section>);
}

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; ghlcheck?: string; metaaccounts?: string }> }) {
  const session = await requireAccess("settings");
  // Webhook links and keys are shown in full here: Owner only (CFO review, 2026-12-04).
  if (session.user.role.key !== "owner") redirect("/settings");
  const owner = true;
  const sp = await searchParams;
  const states = await integrationStates();
  // A switched-off or removed integration isn't checked with its service (faster, and nothing is sent to it).
  const live = <T,>(id: IntegrationId, f: () => Promise<T>) => (states[id] ? Promise.resolve(null) : f());
  const [ghl, arc, siro, recCount, lastRec, gl, glCategory, , arcOwner, mail, st, hy, h] = await Promise.all([live("highlevel", ghlStatus), live("arcsite", arcsiteStatus), live("siro", siroStatus),
    db.callRecording.count(), db.callRecording.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    live("goodleap", goodleapStatus), getSetting("goodleap.categoryId"), Promise.resolve(""), getSetting("arcsite.projectOwner"),
    live("email", emailStatus), live("stripe", stripeStatus), live("patriot", patriotStatus), headers()]);
  const qb = await live("quickbooks", qboStatus);
  const daily = await live("daily", dailyStatus);
  const [siroConn, siroReps] = await Promise.all([getSetting("siro.integrationConnectionId"), getSetting("siro.userMap").then((m) => Object.keys(parseUserMap(m)).length)]);
  const ads = await live("googleads", adsStatus);
  const lsaGhl = states.googleads ? null : await lsaGhlStatus();
  const lsaReview = lsaGhl ? await lsaGhlReviewList() : [];
  const meta = await live("metaads", metaStatus);
  const leadSourceList = meta && !meta.blocked ? await db.leadSource.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  // The ad accounts the Meta token can see: only when the Owner asks (one read-only call to Meta), never on every visit.
  let metaAccounts: MetaAccount[] | null = null, metaAccountsError: string | null = null;
  if (sp.metaaccounts && meta && !meta.blocked) { try { metaAccounts = await listMetaAdAccounts(); } catch (e) { metaAccountsError = (e as Error).message; } }
  // Leads from HighLevel: when the last one came in, and (on request) recent HighLevel contacts that never reached RyzeOS.
  const lastLead = states.highlevel ? null : await lastGhlLead();
  const texts = states.highlevel ? null : await textSyncStatus();
  let missed: MissedLead[] | null = null, missedError: string | null = null;
  if (sp.ghlcheck && ghl?.ok) { try { missed = await missedGhlLeads(30); } catch (e) { missedError = (e as Error).message; } }
  const az = (d: Date | string) => new Date(d).toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const gcal = await gcalConnections();
  // Phone notifications: how many people have the app / a browser saved, and Apple's last answer.
  const [appPeople, webPeople, lastApp, pushLog] = await Promise.all([
    db.deviceToken.findMany({ distinct: ["userId"], select: { userId: true } }).then((r) => r.length),
    db.pushSubscription.findMany({ distinct: ["userId"], select: { userId: true } }).then((r) => r.length),
    db.setting.findUnique({ where: { key: LAST_APP_PUSH } }).then((r) => (r?.value ?? null) as LastAppPush | null),
    db.pushLog.findMany({ orderBy: { createdAt: "desc" }, take: 25, select: { id: true, userId: true, title: true, result: true, ok: true, createdAt: true } })]);
  const logNames = new Map((await db.user.findMany({ where: { id: { in: [...new Set(pushLog.map((r) => r.userId))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const site = stripeSite(h);
  const removed = (Object.keys(INTEGRATIONS) as IntegrationId[]).filter((id) => states[id] === "removed");
  const keyList = (keys: Record<string, boolean>, optional: string[] = []) => (
    <ul className="text-sm space-y-1">{Object.entries(keys).map(([k, set]) => (
      <li key={k} className="flex items-center gap-2">{dot(optional.includes(k) && !set ? null : set)}<code className="text-xs">{k}</code><span className="text-slate-500">{set ? "set" : optional.includes(k) ? "optional, not set" : "missing"}</span></li>))}</ul>);
  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-bold text-slate-900">Integrations</h1>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      {owner && <p className="text-sm text-slate-600">Use a card&apos;s switch to pause an integration (nothing is deleted), or Remove to take it out of RyzeOS.</p>}

      <IntegrationCard id="email" title="Email (Resend)" state={states.email} owner={owner}
        status={() => <>{dot(mail!.ok)}{mail!.ok ? "Connected" : mail!.ok === false ? "Keys set, but not ready" : "Not connected"}</>}>{() => { const m = mail!; return <>
        {keyList(m.keys, ["EMAIL_REPLY_TO"])}
        {m.from && <p className="text-sm text-slate-600">Customers see emails from <b>{m.from}</b>. Replies go to {!m.keys.EMAIL_REPLY_TO ? "that same address" : process.env.EMAIL_REPLY_TO?.trim().toLowerCase() === "rep" ? "the person who pressed Send (their RyzeOS login email)" : <b>{process.env.EMAIL_REPLY_TO?.trim()}</b>}.</p>}
        {m.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{m.error}</p>}
        <p className="text-sm text-slate-600">Pressing Send on a quote or contract, or Email on an invoice, emails the customer their private link. Each email is noted on the customer&apos;s history. If the customer has no email on file, the rep is told to text the link instead.</p>
        {m.keys.RESEND_API_KEY && m.keys.EMAIL_FROM && (
          <form action={testEmailAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Send a test email to<input name="to" type="email" required placeholder="you@example.com" className="block w-64 rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Send test</button>
          </form>
        )}
      </>; }}</IntegrationCard>

      <IntegrationCard id="patriot" title="Card gateway: Tricera / Patriot Payments (card payments)" state={states.patriot} owner={owner}
        status={() => <>{dot(hy!.ok)}{hy!.ok ? (hy!.sandbox ? "Connected (sandbox)" : "Connected") : hy!.ok === false ? "Keys set, but the gateway said no" : "Not connected"}</>}>{() => { const g = hy!; return <>
        {keyList(g.keys)}
        {g.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{g.error}</p>}
        <p className="text-sm text-slate-600">Once the gateway is connected, the &quot;Pay online&quot; buttons open RyzeOS&apos;s own pay page with the gateway&apos;s secure card box (no $5 payment links). The card number goes straight to the gateway; RyzeOS charges exactly what&apos;s owed now and records it on the invoice (deposits move the deal along). Voids and refunds done in the gateway come off the invoice by themselves (webhook, and every 5 minutes).</p>
        <p className="text-sm text-slate-600">Webhook address for the gateway (Webhooks, events transaction.*; optional, it just makes things faster). Opening it also checks the gateway for refunds right away: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all break-all">{site}/api/public/patriot?key={patriotHookKey()}</code></p>
      </>; }}</IntegrationCard>

      <IntegrationCard id="stripe" title={<>Stripe (card payments{envSet("patriot").includes("PATRIOT_SOURCE_KEY") && !states.patriot ? ", not used while the card gateway is on" : ""})</>} state={states.stripe} owner={owner}
        status={() => <>{dot(st!.ok)}{st!.ok ? (st!.test ? "Connected (test mode)" : "Connected") : st!.ok === false ? "Key set, but Stripe said no" : "Not connected"}</>}>{() => { const s = st!; return <>
        {keyList(s.keys)}
        {s.account && <p className="text-sm text-slate-600">Payments go to <b>{s.account}</b>.{s.test ? " Test keys: no real money moves. Use card 4242 4242 4242 4242 with any future date and any CVC." : ""}</p>}
        {s.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p>}
        <p className="text-sm text-slate-600">Customers get a &quot;Pay online&quot; button on their contract&apos;s deposit step and on their invoice link. They pay on Stripe&apos;s secure page and the payment is recorded on the invoice by itself (deposits move the deal along like a deposit the rep records). A financed balance is never offered: GoodLeap pays that. Refunds are done in Stripe, and the invoice is updated by itself.</p>
        <p className="text-sm text-slate-600">Webhook address for Stripe: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all">{site}/api/public/stripe</code> (events: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, charge.refunded).</p>
      </>; }}</IntegrationCard>

      <IntegrationCard id="goodleap" title="GoodLeap (financing)" state={states.goodleap} owner={owner}
        status={() => <>{dot(gl!.ok)}{gl!.ok ? "Connected" : gl!.ok === false ? "Keys set, but GoodLeap said no" : "Not connected"}</>}>{() => { const g = gl!; return <>
        {keyList(g.keys)}
        <p className="text-xs text-slate-500">GoodLeap address: <code>{g.baseUrl}</code>{g.sandbox ? " (sandbox: test keys only)" : ""}. Leave GOODLEAP_BASE_URL unset to use production.</p>
        {g.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{g.error}</p>}
        <p className="text-sm text-slate-600">Quotes show GoodLeap&apos;s monthly payment options and a button to email the customer a GoodLeap application (they fill in their own details on GoodLeap&apos;s site). Loans show on the customer and job with their status, checked every hour, and the job has &quot;Mark install complete&quot;.</p>
        {g.ok && (
          <form action={goodleapCategoryAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Install category for payment options
              <select name="categoryId" defaultValue={glCategory} required className="block rounded-md border border-slate-300 px-2 py-1.5 text-sm">
                <option value="" disabled>Pick one…</option>
                {g.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Save</button>
            {glCategory && !g.categories.some((c) => c.id === glCategory) && <span className="text-xs text-amber-800">The saved category isn&apos;t in GoodLeap&apos;s list anymore (test and live keys use different ones). Pick it again and save.</span>}
            {!glCategory && <span className="text-xs text-amber-800">Pick one so quotes can show payment options (usually Home Improvement).</span>}
          </form>
        )}
      </>; }}</IntegrationCard>

      <IntegrationCard id="arcsite" title="ArcSite (designs → quotes)" state={states.arcsite} owner={owner}
        status={() => <>{dot(arc!.ok)}{arc!.ok ? "Connected" : arc!.ok === false ? "Key set, but ArcSite said no" : "Not connected"}</>}>{() => { const a = arc!; return <>
        {keyList(a.keys)}
        {a.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{a.error}</p>}
        <p className="text-sm text-slate-600">When a rep saves a design in ArcSite, it shows up here as a draft quote: one quote per ArcSite project, one option per drawing, with ArcSite&apos;s items, prices, costs, discount and tax. The customer is matched by email or phone (or added), and the deal goes to the rep with the same email. If the quote was already sent, it isn&apos;t changed; a note is left instead.</p>
        <p className="text-sm text-slate-600">Webhook address for ArcSite: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all">{SITE}/api/public/arcsite</code> (events: drawing created, drawing updated, proposal status changed).</p>
        <p className="text-sm text-slate-600">CRM → ArcSite: when a sales appointment is booked, the CRM creates the ArcSite project with the customer&apos;s name, phone, email and address, owned by the assigned rep (their CRM email must be their ArcSite login). Drawings saved in that project come back as a quote on the same deal. With no rep yet, or a rep who isn&apos;t an ArcSite user, the project goes to the owner below and moves to the rep once they&apos;re assigned.</p>
        <form action={arcsiteOwnerAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          <label className="text-xs text-slate-600">Default ArcSite project owner (an ArcSite user&apos;s email)<input name="owner" type="email" defaultValue={arcOwner} placeholder="e.g. the office's ArcSite login" className="block w-72 rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
          <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Save</button>
          {!arcOwner && <span className="text-xs text-amber-800">Without this, projects are only made once a rep with an ArcSite login is assigned.</span>}
        </form>
        {a.ok && (
          <form action={arcsitePullAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Pull a project now (ArcSite project ID or link)<input name="project" required placeholder="e.g. 36029621653385418" className="block w-72 rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Pull into a quote</button>
          </form>
        )}
      </>; }}</IntegrationCard>

      <IntegrationCard id="siro" title="Siro (appointment recordings)" state={states.siro} owner={owner}
        status={() => <>{dot(siro!.ok)}{siro!.ok ? "Connected" : siro!.ok === false ? "Keys set, but Siro said no" : "Not connected"}</>}>{() => { const r = siro!; return <>
        {keyList(r.keys)}
        {r.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{r.error}</p>}
        <p className="text-sm text-slate-600">Every sales appointment booked, assigned, moved or cancelled here is sent to Siro, so the rep&apos;s recording links to it. When Siro finishes a recording, its summary and a link to listen show on the customer&apos;s page and in the deal&apos;s activity.</p>
        <p className="text-sm text-slate-600">Recordings received: <b>{recCount}</b>{lastRec && <> · last one {lastRec.createdAt.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</>}</p>
        <p className="text-sm text-slate-600">Webhook address for Siro: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all">{SITE}/api/public/siro</code></p>
        <form action={siroConnectionAction} className="space-y-1 border-t border-slate-100 pt-3">
          <label className="block text-xs text-slate-600">Integration connection ID (Siro web app › Integrations)
            <input name="connectionId" defaultValue={siroConn} placeholder="e.g. conn-1a2b3c" autoComplete="off" className="mt-1 block w-full max-w-sm rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm" /></label>
          <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Save</button>
          {siroConn ? <p className="text-xs text-slate-600">The Start recording in Siro button ties each recording to its appointment. If Siro still can&apos;t link one, RyzeOS links it to the rep&apos;s appointment, but only when exactly one appointment of theirs fits the recording time; anything unclear stays unlinked for you to link in Siro. Reps RyzeOS recognises in Siro so far: <b>{siroReps}</b> (learned from each rep&apos;s recordings that Siro linked itself).</p>
            : <p className="text-xs text-amber-800">Without this, the Start recording button opens Siro but can&apos;t tie the recording to the appointment, and unlinked recordings aren&apos;t linked automatically.</p>}
        </form>
        {r.ok && (
          <form action={siroPushUpcomingAction} className="border-t border-slate-100 pt-3">
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Send upcoming appointments to Siro</button>
            <span className="ml-2 text-xs text-slate-500">the next 30 days; new ones are sent automatically</span>
          </form>
        )}
      </>; }}</IntegrationCard>

      <IntegrationCard id="highlevel" title="HighLevel (texting)" state={states.highlevel} owner={owner}
        status={() => <>{dot(ghl!.ok)}{ghl!.ok ? "Connected" : ghl!.ok === false ? "Keys set, but HighLevel said no" : "Not connected"}</>}>{() => { const g = ghl!; return <>
        {keyList(g.keys)}
        {g.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{g.error}</p>}
        <p className="text-sm text-slate-600">Texts go out from your HighLevel sub-account&apos;s number to the matching HighLevel contact (found or created by phone), so they also show in HighLevel&apos;s Conversations. Replies show on each customer&apos;s page and under Customer texts.</p>
        {g.ok && <p className="flex items-center gap-2 text-sm">{dot(g.readTexts)}{g.readTexts ? "Can read conversations (two-way texting works)"
          : <span>Can&apos;t read conversations yet: in HighLevel, edit the Private Integration and tick View Conversations and View Conversation Messages.{g.readError ? ` (${g.readError})` : ""}</span>}</p>}
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <p className="text-sm font-medium text-slate-900">Links for your two HighLevel workflows (Automation → Workflows → Webhook action, method POST)</p>
          {([["Lead link", "new Meta, Google LSA and website leads become New Leads", "lead"], ["Replies link", "a customer's text shows in RyzeOS right away", "text"]] as const).map(([label, what, path]) => {
            const link = `${SITE}/api/public/highlevel/${path}?key=${highlevelKey()}`;
            return (
              <div key={path} className="rounded-lg border border-slate-200 p-3">
                <div className="flex flex-wrap items-center gap-2"><b className="text-sm">{label}</b><span className="text-xs text-slate-500">{what}</span>
                  <CopyLink text={link} label="Copy" className="ml-auto rounded-md bg-violet-700 px-3 py-1 text-sm font-medium text-white" /></div>
                <code className="mt-1 block break-all text-xs text-slate-600 select-all">{link}</code>
              </div>);
          })}
          <p className="text-xs text-slate-500">Keep these links private: anyone with one could send RyzeOS fake leads. Texts sent from the HighLevel app also show up here within about 2 minutes.</p>
        </div>
        {texts && (
          <div id="ghl-texts" className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-sm font-medium text-slate-900">Customer texts (📱 inbox)</p>
            <p className="flex items-center gap-2 text-sm">{dot(texts.sync ? texts.sync.ok && Date.now() - texts.sync.at < 10 * 60_000 : null)}{texts.sync
              ? texts.sync.ok
                ? <span>Last checked HighLevel for new texts {az(new Date(texts.sync.at))}{texts.sync.added ? ` (${texts.sync.added} new)` : ""}. RyzeOS checks every 2 minutes, and every 45 seconds while anyone has it open.</span>
                : <span>Couldn&apos;t read texts from HighLevel {az(new Date(texts.sync.at))}: {texts.sync.error}</span>
              : <span>RyzeOS hasn&apos;t checked HighLevel for texts yet.</span>}</p>
            <p className="flex items-center gap-2 text-sm">{dot(texts.lastWebhook ? true : null)}{texts.lastWebhook
              ? <span>Instant replies are on: HighLevel last sent a reply {az(new Date(texts.lastWebhook))}.</span>
              : <span>Instant replies aren&apos;t set up yet (texts still arrive within about a minute). To make them show the second they arrive:</span>}</p>
            {!texts.lastWebhook && (
              <ol className="list-decimal space-y-1 pl-6 text-sm text-slate-600">
                <li>In HighLevel, open <b>Automation → Workflows</b> and click <b>+ Create Workflow → Start from scratch</b>.</li>
                <li>Click <b>Add New Trigger</b>, pick <b>Customer Replied</b>, add the filter <b>Reply channel is SMS</b>, and save the trigger.</li>
                <li>Click <b>+</b> under the trigger, pick <b>Webhook</b>, set Method to <b>POST</b>, and paste the <b>Replies link</b> above into URL. Save the action.</li>
                <li>Name the workflow &quot;RyzeOS replies&quot;, turn on <b>Allow re-entry</b> in its Settings tab, then switch it from Draft to <b>Publish</b> and click <b>Save</b>.</li>
              </ol>)}
          </div>)}
        <div id="ghl-leads" className="space-y-2 border-t border-slate-100 pt-3">
          <p className="text-sm font-medium text-slate-900">Leads from HighLevel</p>
          <p className="flex items-center gap-2 text-sm">{dot(lastLead ? true : null)}{lastLead
            ? <span>Last lead came in {az(lastLead.createdAt)} ({(lastLead.changes as { source?: string } | null)?.source ?? "HighLevel"}{(lastLead.changes as { via?: string } | null)?.via === "check" ? ", added by hand" : ""}).</span>
            : <span>No leads have come in from HighLevel yet. In HighLevel, make a workflow with the trigger <b>Contact Created</b> and a <b>Webhook</b> action (method POST) that uses the Lead link above.</span>}</p>
          {g.ok && !missed && <a href="/settings/integrations?ghlcheck=1#ghl-leads" className="inline-block rounded-md border border-violet-300 px-3 py-1.5 text-sm font-medium text-violet-800">Check HighLevel for missed leads</a>}
          {missedError && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">Couldn&apos;t read HighLevel contacts: {missedError}. In HighLevel, edit the Private Integration and tick View Contacts.</p>}
          {missed && (missed.length === 0
            ? <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-900">Every HighLevel contact from the last 30 days is already in RyzeOS.</p>
            : <form action={ghlAddLeadsAction} className="space-y-2">
                <p className="text-sm text-slate-600">{missed.length} HighLevel contact{missed.length === 1 ? "" : "s"} from the last 30 days {missed.length === 1 ? "isn't" : "aren't"} in RyzeOS. Untick any that aren&apos;t real leads (a vendor, a friend), check the source, then add them.</p>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {missed.map((m) => (
                    <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
                      <input type="checkbox" name="id" value={m.id} defaultChecked className="h-5 w-5" aria-label={`Add ${m.name}`} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900">{m.name}</p>
                        <p className="text-xs text-slate-500 break-all">{[m.phone, m.email, m.addedAt ? `added ${az(m.addedAt)}` : "", m.ghlSource ? `HighLevel source: ${m.ghlSource}` : "", m.tags.length ? `tags: ${m.tags.join(", ")}` : ""].filter(Boolean).join(" · ")}</p>
                      </div>
                      <select name={`source:${m.id}`} defaultValue={(LEAD_SOURCES as readonly string[]).includes(m.source) ? m.source : "GoHighLevel"} className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" aria-label="Lead source">
                        {LEAD_SOURCES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </li>))}
                </ul>
                <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Add ticked contacts to New leads</button>
              </form>)}
        </div>
        {g.ok && (
          <form action={testTextAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Send a test text to<input name="to" required placeholder="Your cell, e.g. 602-555-1234" className="block rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Send test</button>
          </form>
        )}
      </>; }}</IntegrationCard>


      <WebsiteLeadsCard />

      <IntegrationCard id="quickbooks" title="QuickBooks Online (accounting)" state={states.quickbooks} owner={owner}
        status={() => <>{dot(qb!.ok)}{qb!.ok ? `Connected${qb!.company ? ` to ${qb!.company}` : ""}${qb!.sandbox ? " (sandbox)" : ""}` : qb!.ok === false ? "Connected, but QuickBooks said no" : qb!.keys.QBO_CLIENT_ID && qb!.keys.QBO_CLIENT_SECRET ? "Keys set, not connected yet" : "Not connected"}</>}>{() => { const q = qb!; const cfg = q.config; const sel = "block w-full rounded-md border border-slate-300 px-2 py-2 text-sm"; return <>
        {keyList(q.keys, ["QBO_SANDBOX"])}
        {q.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{q.error}</p>}
        <p className="text-sm text-slate-600">Sends RyzeOS money records to QuickBooks so nobody types them in twice: customers, invoices, payments (card, check, cash, ACH, GoodLeap), approved vendor bills, and finalized sub pay and commissions (as bills to the sub or rep). Only records dated on or after the start date go; anything imported from Jobber and test customers never go. Every 15 minutes, or press Sync now. Nothing in QuickBooks is read back into RyzeOS, and QuickBooks never emails your customers.</p>
        {!q.connected && (
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm text-slate-600">
            <p>Redirect URI for your Intuit developer app (copy it exactly):</p>
            <div className="flex flex-wrap items-center gap-2"><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all break-all">{q.redirectUri}</code><CopyLink text={q.redirectUri} label="Copy" className="rounded-md bg-violet-700 px-3 py-1 text-sm font-medium text-white" /></div>
            {owner && q.keys.QBO_CLIENT_ID && q.keys.QBO_CLIENT_SECRET
              ? <a href="/api/quickbooks/connect" className="inline-block rounded-xl bg-[#2CA01C] px-5 py-3 font-semibold text-white" data-testid="qbo-connect">Connect to QuickBooks</a>
              : <p className="text-xs text-slate-500">{owner ? "Add QBO_CLIENT_ID and QBO_CLIENT_SECRET in Netlify, then the Connect to QuickBooks button shows here." : "The Owner connects QuickBooks."}</p>}
          </div>
        )}
        {q.connected && q.ok && (
          <form action={quickbooksConfigAction} className="space-y-3 border-t border-slate-100 pt-3">
            <label className="block text-xs text-slate-600">Start date: send records dated on or after this day. Pick the day after the last one you typed into QuickBooks by hand.
              <input type="date" name="startDate" defaultValue={cfg.startDate} required className="mt-1 block rounded-md border border-slate-300 px-2 py-2 text-sm" /></label>
            <fieldset className="grid gap-2 sm:grid-cols-2 text-sm">
              <legend className="mb-1 text-xs text-slate-600">What to send</legend>
              {([["sales", "Customers, invoices and payments"], ["bills", "Approved vendor bills"], ["subPay", "Finalized sub pay"], ["commissions", "Finalized rep commissions"]] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5"><input type="checkbox" name={k} defaultChecked={cfg[k]} className="h-5 w-5" />{l}</label>))}
            </fieldset>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-600">Product/service on invoice lines (sets the income account)
                <select name="incomeItemId" defaultValue={cfg.incomeItemId} className={sel}><option value="">Pick one…</option>{q.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></label>
              <label className="text-xs text-slate-600">Payments go into
                <select name="depositAccountId" defaultValue={cfg.depositAccountId} className={sel}><option value="">Undeposited Funds (recommended)</option>{q.depositAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
              {([["materialsAccountId", "Expense account for vendor bills (materials)"], ["subPayAccountId", "Expense account for sub pay"], ["commissionAccountId", "Expense account for commissions"]] as const).map(([k, l]) => (
                <label key={k} className="text-xs text-slate-600">{l}
                  <select name={k} defaultValue={cfg[k]} className={sel}><option value="">Pick one…</option>{q.expenseAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>))}
            </div>
            <p className="text-xs text-slate-500">Ask your CFO or bookkeeper which ones to pick. Customers and vendors already in QuickBooks with the same name are reused, not doubled.</p>
            {owner && <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>}
          </form>
        )}
        {q.connected && (
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
            <p className="text-slate-600">In QuickBooks so far: {(["customer", "invoice", "payment", "bill", "vendor"] as const).map((k, i) => <span key={k}>{i ? " · " : ""}<b>{q.counts[k] ?? 0}</b> {k}s</span>)}</p>
            {q.lastRun && <p className="text-slate-600">Last sync {new Date(q.lastRun.at).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}: {q.lastRun.error ? <span className="text-red-700">{q.lastRun.error}</span> : `${q.lastRun.sent} new, ${q.lastRun.updated} changed${q.lastRun.failed ? `, ${q.lastRun.failed} failed` : ""}`}</p>}
            {q.problems.length > 0 && (
              <details className="rounded-lg border border-amber-200 bg-amber-50 p-3" open>
                <summary className="cursor-pointer font-medium text-amber-900">Needs attention ({q.problems.length})</summary>
                <ul className="mt-2 space-y-1.5 text-xs text-amber-900">{q.problems.map((p, i) => <li key={i}><b>{p.label}</b>: {p.error}</li>)}</ul>
                <p className="mt-2 text-xs text-amber-800">These are tried again by themselves after you fix the cause (in RyzeOS or QuickBooks).</p>
              </details>)}
            <div className="flex flex-wrap items-center gap-3">
              <form action={quickbooksSyncAction}><button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white" data-testid="qbo-sync">Sync now</button></form>
              {owner && <details className="confirm-pop">
                <summary className="cursor-pointer text-xs font-medium text-red-700 hover:underline">Disconnect</summary>
                <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                  <p className="text-base font-semibold text-slate-900">Disconnect QuickBooks?</p>
                  <p className="text-slate-600">RyzeOS stops sending to QuickBooks and forgets the sign-in. Nothing already in QuickBooks is changed. Connect again any time; records already sent won&apos;t be sent twice.</p>
                  <form action={quickbooksDisconnectAction}><button className="w-full rounded-xl bg-red-600 px-4 py-3 font-semibold text-white">Yes, disconnect</button></form>
                </div></details>}
            </div>
          </div>
        )}
      </>; }}</IntegrationCard>

      <IntegrationCard id="googleads" title="Google Ads + LSA (ad spend and LSA leads, read only)" state={states.googleads} owner={owner}
        status={() => <>{dot(ads!.connected ? (ads!.lastRun ? ads!.lastRun.ok : null) : null)}{ads!.connected ? (ads!.config.customerId ? `Connected · ${ads!.config.accountName ?? showCustomerId(ads!.config.customerId)}` : "Connected, pick an account") : ads!.keys.GOOGLE_ADS_CLIENT_ID && ads!.keys.GOOGLE_ADS_CLIENT_SECRET ? "Keys set, not connected yet" : "Not connected"}</>}>{() => { const a = ads!; const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; return <>
        {keyList(a.keys, ["GOOGLE_ADS_DEVELOPER_TOKEN"])}
        <p className="text-sm text-slate-600">Reads what Google Ads charges you, so cost per lead doesn&apos;t have to be typed in: spend per campaign per day, and every Local Services (LSA) lead with whether you were charged and whether Google credited it back. LSA leads are matched to RyzeOS customers by phone number. Every night it reads the last 30 days again, because Google keeps adjusting recent spend and credits. RyzeOS only reads; it never changes anything in Google Ads.</p>
        <div className="space-y-2 border-t border-slate-100 pt-3 text-sm text-slate-600">
          <p>Authorized redirect URI for the Google Cloud OAuth client (type <b>Web application</b>), copy it exactly:</p>
          <div className="flex flex-wrap items-center gap-2"><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all break-all" data-testid="gads-redirect">{adsRedirectUri()}</code><CopyLink text={adsRedirectUri()} label="Copy" className="rounded-md bg-violet-700 px-3 py-1 text-sm font-medium text-white" /></div>
          {!a.connected && (owner && a.keys.GOOGLE_ADS_CLIENT_ID && a.keys.GOOGLE_ADS_CLIENT_SECRET
            ? <a href="/api/google-ads/connect" className="inline-block rounded-xl bg-[#1a73e8] px-5 py-3 font-semibold text-white" data-testid="gads-connect">Connect Google Ads</a>
            : <p className="text-xs text-slate-500">Add GOOGLE_ADS_CLIENT_ID and GOOGLE_ADS_CLIENT_SECRET in Netlify, then the Connect Google Ads button shows here. Connect on a computer where you&apos;re signed in to RyzeOS.</p>)}
        </div>
        {a.connected && (
          <form action={googleAdsAccountAction} className="space-y-3 border-t border-slate-100 pt-3" data-testid="gads-account">
            <p className="text-sm text-slate-600">Signed in{a.googleEmail ? <> as <b>{a.googleEmail}</b></> : ""}.{a.accessible.length ? ` This login can open ${a.accessible.length} Google Ads account${a.accessible.length === 1 ? "" : "s"}.` : ""}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-600">Google Ads account to read (customer ID, top right in Google Ads)
                {a.accessible.length > 0
                  ? <select name="customerId" defaultValue={a.config.customerId} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-2 text-sm"><option value="">Pick one…</option>{[...new Set([...a.accessible, ...(a.config.customerId ? [a.config.customerId] : [])])].map((id) => <option key={id} value={id}>{showCustomerId(id)}{id === a.config.customerId && a.config.accountName ? ` · ${a.config.accountName}` : ""}</option>)}</select>
                  : <input name="customerId" defaultValue={a.config.customerId ? showCustomerId(a.config.customerId) : ""} placeholder="123-456-7890" inputMode="numeric" className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-2 text-sm" />}</label>
              <label className="text-xs text-slate-600">Manager account ID (only if your access comes through one)
                <input name="loginCustomerId" defaultValue={a.config.loginCustomerId ? showCustomerId(a.config.loginCustomerId) : ""} placeholder="Leave blank if none" inputMode="numeric" className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-2 text-sm" /></label>
            </div>
            {owner && <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save and pull</button>}
          </form>
        )}
        {a.connected && (
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm" data-testid="gads-summary">
            {a.config.customerId && <>
              <p className="font-medium text-slate-800">Last 30 days</p>
              <ul className="space-y-1 text-slate-600">
                {a.spend.length ? a.spend.map((r) => <li key={r.source}><b>{r.source}</b>: {money(r.cost)} spend{r.clicks ? ` · ${r.clicks.toLocaleString("en-US")} clicks` : ""}</li>) : <li>No spend pulled yet.</li>}
                <li><b>LSA leads</b>: {a.lsa.total} from Google · {a.lsa.charged} charged · {a.lsa.credited} credited back{a.lsa.pending ? ` · ${a.lsa.pending} under review` : ""} · {a.lsa.matched} matched to a RyzeOS customer</li>
              </ul></>}
            {a.lastRun && <p className="text-slate-600">Last pull {new Date(a.lastRun.at).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}: {a.lastRun.error ? <span className="text-red-700">{a.lastRun.error}</span> : `${a.lastRun.from} to ${a.lastRun.to}, ${a.lastRun.spendRows} campaign-days, ${a.lastRun.lsaLeads} LSA leads`}{a.lastRun.lsaError ? <span className="block text-amber-800">LSA leads couldn&apos;t be read: {a.lastRun.lsaError}. Reports keep using the typed spend for these days until a pull fully works.</span> : null}</p>}
            <div className="flex flex-wrap items-center gap-3">
              <form action={googleAdsSyncAction}><button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white" data-testid="gads-sync">Sync now</button></form>
              {owner && <details className="confirm-pop">
                <summary className="cursor-pointer text-xs font-medium text-red-700 hover:underline">Disconnect</summary>
                <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl">
                  <p className="text-base font-semibold text-slate-900">Disconnect Google Ads?</p>
                  <p className="text-slate-600">RyzeOS stops reading Google Ads and cancels its sign-in at Google. Nothing in Google Ads changes, and the spend and LSA leads already pulled stay in RyzeOS. Connect again any time.</p>
                  <form action={googleAdsDisconnectAction}><button className="w-full rounded-xl bg-red-600 px-4 py-3 font-semibold text-white">Yes, disconnect</button></form>
                </div></details>}
            </div>
          </div>
        )}
        {lsaGhl && <LsaGhlSection s={lsaGhl} review={lsaReview} />}
      </>; }}</IntegrationCard>

      <IntegrationCard id="metaads" title="Meta ad spend (Facebook / Instagram ads, read only)" state={states.metaads} owner={owner}
        status={() => <>{dot(meta!.blocked ? null : meta!.lastRun ? meta!.lastRun.ok && !meta!.lastRun.error : null)}{meta!.blocked ? meta!.blocked : meta!.config.accountId ? `On · ${meta!.config.accountName ?? `act_${meta!.config.accountId}`}` : "On, pick an ad account"}</>}>{() => { const m = meta!; const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; return <>
        {keyList({ META_ADS_ACCESS_TOKEN: m.tokenSet, META_ADS_SYNC_ENABLED: m.enabled }, [])}
        <p className="text-sm text-slate-600">Reads what Meta charged for ads: spend per campaign per hour for the last 30 whole Arizona days, from the one ad account you pick. Each hour is put on the Arizona day it falls in, so the ad account&apos;s own time zone doesn&apos;t shift days. A day only counts when Meta&apos;s hours add up to its own daily total for the account and the campaigns add up to the account every hour; a month uses Meta&apos;s numbers in Reports only when every day of it counts, otherwise the typed spend is used. Meta gives no price per lead, so any per-lead cost from it is an average. RyzeOS only reads; it never changes anything in Meta. There is no nightly pull yet: it only runs when you press Sync now.</p>
        <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="meta-token-note">The token is a Meta system user token with only <b>ads_read</b>. It goes only in Netlify as META_ADS_ACCESS_TOKEN (secret, Functions scope). Never paste it here, in Social → Connect, in a message or in an email. RyzeOS never shows it.</p>
        {!m.blocked && (
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm" data-testid="meta-account">
            <p className="text-slate-600">Ad account: {m.config.accountId ? <b>{m.config.accountName ?? "(no name from Meta)"} · act_{m.config.accountId}{m.config.currency ? ` · ${m.config.currency}` : ""}</b> : <b>none picked</b>}</p>
            {metaAccountsError && <p className="text-red-700">{metaAccountsError}</p>}
            {metaAccounts ? (metaAccounts.length
              ? <form action={metaAdsAccountAction} className="space-y-2"><p className="text-xs text-slate-500">Ad accounts this token can see, with Meta&apos;s own names. Pick the one to read.</p>
                  {metaAccounts.map((a) => <label key={a.id} className="flex items-center gap-2"><input type="radio" name="accountId" value={a.id} defaultChecked={a.id === m.config.accountId} required />{a.name ?? "(no name)"} · act_{a.id} · {a.currency ?? "?"}{a.timeZone ? ` · ${a.timeZone}` : ""}</label>)}
                  {owner && <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Use this ad account</button>}</form>
              : <p className="text-slate-600">The token can&apos;t see any ad accounts. Assign the ad account to the system user in Meta Business Settings.</p>)
              : <a href="/settings/integrations?metaaccounts=1#metaads" className="inline-block text-sm font-medium text-violet-700 hover:underline" data-testid="meta-show-accounts">{m.config.accountId ? "Change ad account…" : "Show the ad accounts the token can see…"}</a>}
          </div>
        )}
        {!m.blocked && m.config.accountId && (
          <form action={metaAdsLeadSourceAction} className="space-y-2 border-t border-slate-100 pt-3 text-sm" data-testid="meta-lead-source">
            <label className="block text-slate-600">Lead source Meta spend belongs to (Reports use Meta spend only for this one)
              <select name="leadSourceId" defaultValue={m.config.leadSourceId ?? ""} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-2 text-sm">
                <option value="">Not picked: don&apos;t use Meta spend in Reports</option>
                {leadSourceList.map((ls) => <option key={ls.id} value={ls.id}>{ls.name}</option>)}</select></label>
            {!m.leadSource && <p className="text-amber-800">Not picked yet, so Reports keep using the typed spend for every source.</p>}
            {owner && <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save lead source</button>}
          </form>
        )}
        {!m.blocked && m.config.accountId && (
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm" data-testid="meta-summary">
            {m.last30 && <p className="text-slate-600"><b>Last 30 days pulled</b>: {money(m.last30.cost)} spend{m.last30.clicks ? ` · ${m.last30.clicks.toLocaleString("en-US")} clicks` : ""}</p>}
            {m.missingDays.length > 0 && <p className="text-amber-800">Days not confirmed (not pulled, or Meta&apos;s account total was missing or didn&apos;t match): {m.missingDays.slice(0, 4).map((g) => g.from === g.to ? g.from : `${g.from} to ${g.to}`).join(", ")}{m.missingDays.length > 4 ? "…" : ""}. Months with such days use the typed spend.</p>}
            {m.zoneProblem && <p className="text-amber-800" data-testid="meta-zone-card">Reports don&apos;t use Meta figures right now: {m.zoneProblem}. The Meta lead source keeps its typed spend.</p>}
            {m.lastRun ? <p className="text-slate-600">Last pull for this account {new Date(m.lastRun.at).toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}: {!m.lastRun.ok ? <span className="text-red-700">{m.lastRun.error}{/Nothing was (changed|saved|read)/i.test(m.lastRun.error ?? "") ? "" : " Nothing was changed."}</span>
              : <>{m.lastRun.from} to {m.lastRun.to}{m.lastRun.dayBasis ? " (Arizona days)" : ""}, {m.lastRun.spendRows} campaign-days, {m.lastRun.confirmed ?? 0} days confirmed{(m.lastRun.noTotal ?? 0) ? `, ${m.lastRun.noTotal} with no account total from Meta` : ""}{(m.lastRun.mismatch ?? 0) ? `, ${m.lastRun.mismatch} where the hours or campaigns didn't add up to Meta's total` : ""}{(m.lastRun.incomplete ?? 0) ? `, ${m.lastRun.incomplete} waiting for a day that isn't over yet on the ad account's clock` : ""}{m.lastRun.pulledFrom ? <span className="block text-xs text-slate-500" data-testid="meta-pulled-days">Ad account days read ({m.config.timeZone ?? "account time zone"}): {m.lastRun.pulledFrom} to {m.lastRun.pulledTo}</span> : null}{m.lastRun.error ? <span className="block text-amber-800">{m.lastRun.error}</span> : null}</>}</p>
              : <p className="text-slate-600">No pull yet for this ad account.</p>}
            <p className="text-xs text-slate-500" data-testid="meta-version">Meta API version asked for: {m.apiVersion.ok ? m.apiVersion.version : "refused"}{m.lastRun?.servedVersion ? ` · Meta said it answered on ${m.lastRun.servedVersion}` : m.lastRun ? " · Meta didn't say which version answered" : ""}</p>
            {m.lastRun?.versionWarning && <p className="rounded bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="meta-version-warning">Meta sent a version warning on the last pull: &ldquo;{m.lastRun.versionWarning}&rdquo;. Nothing from that pull was used.</p>}
            {owner && <form action={metaAdsSyncAction}><button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white" data-testid="meta-sync">Sync now</button></form>}
          </div>
        )}
      </>; }}</IntegrationCard>

      <IntegrationCard id="googlecalendar" title="Google Calendar (staff calendars)" state={states.googlecalendar} owner={owner}
        status={() => <>{dot(gcalKeysSet() ? true : null)}{gcalKeysSet() ? `Ready · ${gcal.length} ${gcal.length === 1 ? "person" : "people"} connected` : "Keys not set yet"}</>}>{() => <>
        {keyList({ GOOGLE_CALENDAR_CLIENT_ID: !!process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim(), GOOGLE_CALENDAR_CLIENT_SECRET: !!process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim() })}
        <p className="text-sm text-slate-600">Each person connects their own Google Calendar in My account. Their RyzeOS appointments, installs, tasks, events and time off go on a &quot;RyzeOS&quot; calendar in their Google account, and their Google busy times block that time in RyzeOS (Open slots, online booking, assigning). Only &quot;busy&quot; is read, never event details. Practice customers never sync. Every 5 minutes.</p>
        <div className="space-y-2 border-t border-slate-100 pt-3 text-sm text-slate-600">
          <p>Authorized redirect URI for your Google Cloud OAuth client (copy it exactly):</p>
          <div className="flex flex-wrap items-center gap-2"><code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all break-all">{gcalRedirectUri()}</code><CopyLink text={gcalRedirectUri()} label="Copy" className="rounded-md bg-violet-700 px-3 py-1 text-sm font-medium text-white" /></div>
        </div>
        {gcal.length > 0 && (
          <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-1 text-sm" data-testid="gcal-people">{gcal.map((c) => (
            <li key={c.userId} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-2">
              {dot(c.needsReconnect || c.lastError ? false : true)}<span className="font-medium text-slate-800">{c.user.name}</span>
              <span className="text-slate-500">{[c.googleEmail, c.push && c.pull ? "both ways" : c.push ? "to Google only" : "busy times only"].filter(Boolean).join(" · ")}</span>
              {(c.needsReconnect || c.lastError) && <span className="basis-full text-xs text-red-700">{c.lastError}</span>}
            </li>))}</ul>)}
      </>}</IntegrationCard>


      <IntegrationCard id="daily" title="Video meetings (Daily.co)" state={states.daily} owner={owner}
        status={() => <>{dot(daily!.ok)}{daily!.ok ? "Connected" : daily!.ok === false ? "Key set, but Daily said no" : "Key not set yet"}</>}>{() => <>
        {keyList({ DAILY_API_KEY: !!process.env.DAILY_API_KEY?.trim() })}
        {daily!.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{daily!.error}</p>}
        <p className="text-sm text-slate-600">Runs the video and the transcript for Video meetings. Transcripts need a card on file at Daily. Video is never saved. The first 10,000 participant minutes each month are free.</p>
        {daily!.ok !== true && (
          <ol className="list-decimal space-y-1 border-t border-slate-100 pt-3 pl-5 text-sm text-slate-600">
            <li>Go to <a href="https://dashboard.daily.co" target="_blank" rel="noreferrer" className="text-violet-700 hover:underline">dashboard.daily.co</a>, sign up, and add a card under <b>Billing</b> (transcripts need it).</li>
            <li>Open <b>Developers</b> and copy the <b>API key</b>.</li>
            <li>In Netlify → Site configuration → Environment variables, add <code className="text-xs">DAILY_API_KEY</code> and paste it.</li>
            <li>Deploys → Trigger deploy → Deploy site. Then come back here: the dot turns green.</li>
          </ol>)}
      </>}</IntegrationCard>

      <section id="push" className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-5 space-y-3" data-testid="push-card">
        <h2 className="font-semibold text-slate-900">Phone notifications (RyzeOS iPhone/iPad app)</h2>
        <p className="flex items-center gap-1.5 text-sm">{dot(apnsReady() ? (lastApp && !lastApp.ok ? false : true) : false)}{apnsReady() ? (lastApp && !lastApp.ok ? "Keys set, but Apple refused the last one" : "Ready") : "Apple push key missing: the app gets no notifications"}</p>
        {keyList({ APNS_KEY_ID: !!process.env.APNS_KEY_ID?.trim(), APNS_TEAM_ID: !!process.env.APNS_TEAM_ID?.trim(), APNS_KEY: !!process.env.APNS_KEY?.trim() })}
        <p className="text-sm text-slate-600">{appPeople} {appPeople === 1 ? "person has" : "people have"} the app with notifications on · {webPeople} with browser / Home Screen notifications on.</p>
        {lastApp && <p className={`text-sm ${lastApp.ok ? "text-slate-600" : "rounded bg-red-50 px-3 py-2 text-red-800"}`}>Last app notification {az(lastApp.at)}: {lastApp.ok ? "delivered to Apple ✓" : apnsReasonText(lastApp.reason)}</p>}
        {pushLog.length > 0 && (
          <details className="border-t border-slate-100 pt-3 text-sm" data-testid="push-log">
            <summary className="cursor-pointer font-medium text-slate-800">Last {pushLog.length} alerts (who, and whether it reached their phone)</summary>
            <ul className="mt-2 divide-y divide-slate-100">{pushLog.map((r) => (
              <li key={r.id} className="py-1.5"><span aria-hidden>{r.ok ? "✅" : "⚠️"}</span> <b className="text-slate-800">{logNames.get(r.userId) ?? "Someone"}</b> · {r.title} <span className="text-xs text-slate-400">{az(r.createdAt)}</span>
                <div className="pl-6 text-xs text-slate-500">{r.result}</div></li>))}</ul>
          </details>)}
        <p className="text-sm text-slate-600">Messages, task, appointment and approval alerts reach the App Store app through Apple. Anyone can check their own phone in Messages with <b>Send me a test</b>.</p>
        {!apnsReady() && (
          <ol className="list-decimal space-y-1 border-t border-slate-100 pt-3 pl-5 text-sm text-slate-600">
            <li>Go to developer.apple.com, sign in, then <b>Certificates, IDs &amp; Profiles</b> → <b>Keys</b> → <b>+</b>.</li>
            <li>Name it &quot;RyzeOS push&quot;, tick <b>Apple Push Notifications service (APNs)</b>, Continue, Register, then <b>Download</b> (you can only download it once).</li>
            <li>In Netlify → Site configuration → Environment variables, add <code className="text-xs">APNS_KEY_ID</code> (the Key ID on that page), <code className="text-xs">APNS_TEAM_ID</code> (Team ID, top right of the Apple Developer site) and <code className="text-xs">APNS_KEY</code> (open the downloaded .p8 file in TextEdit and paste all of it).</li>
            <li>Deploys → Trigger deploy → Deploy site. Then open Messages in the app and tap <b>Send me a test</b>.</li>
          </ol>)}
      </section>

      {removed.length > 0 && (
        <section className="rounded-xl border border-dashed border-slate-300 p-5 space-y-3" data-testid="removed-integrations">
          <h2 className="font-semibold text-slate-700">Removed</h2>
          <ul className="divide-y divide-slate-100">{removed.map((id) => {
            const keys = envSet(id);
            return (
              <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="flex-1 font-medium text-slate-700">{INTEGRATIONS[id].name}</span>
                {owner && <form action={integrationSwitchAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="to" value="on" />
                  <button className="rounded-md border border-slate-300 bg-white px-3 py-1 text-sm font-medium text-slate-700" data-testid={`restore-${id}`}>Add back</button></form>}
                <p className="basis-full text-xs text-slate-500">{keys.length
                  ? <>Still in Netlify: {keys.map((k, i) => <span key={k}>{i ? ", " : ""}<code>{k}</code></span>)}. Delete {keys.length > 1 ? "them" : "it"} in Netlify → Site configuration → Environment variables to remove it completely.</>
                  : "Its keys are gone from Netlify too, so it's fully removed."}</p>
              </li>);
          })}</ul>
        </section>
      )}
    </div>
  );
}
