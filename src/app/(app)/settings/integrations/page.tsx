import { requireAccess } from "@/lib/auth";
import { e164, textingNumbers, textingStatus } from "@/lib/ringcentral";
import { arcsiteOwnerAction, arcsitePullAction, goodleapCategoryAction, siroPushUpcomingAction, testEmailAction, testTextAction } from "./actions";
import { emailStatus } from "@/lib/email";
import { goodleapStatus } from "@/lib/goodleap";
import { getSetting } from "@/lib/settings";
import { siroStatus } from "@/lib/siro";
import { db } from "@/lib/db";
import { arcsiteStatus } from "@/lib/arcsite";
import { ghlStatus } from "@/lib/highlevel";
import { highlevelKey } from "@/lib/customer-texts";
import { CopyLink } from "@/components/copy-link";

export const dynamic = "force-dynamic";
// Netlify sets URL to the primary domain, so webhook addresses follow a domain change.
const SITE = process.env.URL ?? "https://ryzecrm.netlify.app";

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAccess("settings");
  const sp = await searchParams;
  const [rc, ghl, arc, siro, recCount, lastRec, gl, glCategory, arcOwner, mail] = await Promise.all([textingStatus(), ghlStatus(), arcsiteStatus(), siroStatus(),
    db.callRecording.count(), db.callRecording.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    goodleapStatus(), getSetting("goodleap.categoryId"), getSetting("arcsite.projectOwner"), emailStatus()]);
  const allKeys = Object.values(rc.keys).every(Boolean);
  const nums = rc.signIn === "ok" ? await textingNumbers().catch((e: Error) => ({ error: e.message })) : null;
  const dot = (ok: boolean | null) => <span className={`inline-block h-2.5 w-2.5 rounded-full ${ok === null ? "bg-slate-300" : ok ? "bg-green-500" : "bg-red-500"}`} />;
  return (
    <div className="space-y-5 max-w-3xl">
      <h1 className="text-2xl font-bold text-slate-900">Integrations</h1>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2"><h2 className="font-semibold text-slate-900">Email (Resend)</h2>
          <span className="ml-auto flex items-center gap-1.5 text-sm">{dot(mail.ok)}{mail.ok ? "Connected" : mail.ok === false ? "Keys set, but not ready" : "Not connected"}</span></div>
        <ul className="text-sm space-y-1">{Object.entries(mail.keys).map(([k, set]) => (
          <li key={k} className="flex items-center gap-2">{dot(k === "EMAIL_REPLY_TO" && !set ? null : set)}<code className="text-xs">{k}</code><span className="text-slate-500">{set ? "set" : k === "EMAIL_REPLY_TO" ? "optional, not set" : "missing"}</span></li>))}</ul>
        {mail.from && <p className="text-sm text-slate-600">Customers see emails from <b>{mail.from}</b>. Replies go to {!mail.keys.EMAIL_REPLY_TO ? "that same address" : process.env.EMAIL_REPLY_TO?.trim().toLowerCase() === "rep" ? "the person who pressed Send (their RyzeOS login email)" : <b>{process.env.EMAIL_REPLY_TO?.trim()}</b>}.</p>}
        {mail.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{mail.error}</p>}
        <p className="text-sm text-slate-600">Pressing Send on a quote or contract, or Email on an invoice, emails the customer their private link. Each email is noted on the customer&apos;s history. If the customer has no email on file, the rep is told to text the link instead.</p>
        {mail.keys.RESEND_API_KEY && mail.keys.EMAIL_FROM && (
          <form action={testEmailAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Send a test email to<input name="to" type="email" required placeholder="you@example.com" className="block w-64 rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Send test</button>
          </form>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2"><h2 className="font-semibold text-slate-900">GoodLeap (financing)</h2>
          <span className="ml-auto flex items-center gap-1.5 text-sm">{dot(gl.ok)}{gl.ok ? "Connected" : gl.ok === false ? "Keys set, but GoodLeap said no" : "Not connected"}</span></div>
        <ul className="text-sm space-y-1">{Object.entries(gl.keys).map(([k, set]) => (
          <li key={k} className="flex items-center gap-2">{dot(set)}<code className="text-xs">{k}</code><span className="text-slate-500">{set ? "set" : "missing"}</span></li>))}</ul>
        <p className="text-xs text-slate-500">GoodLeap address: <code>{gl.baseUrl}</code>{gl.sandbox ? " (sandbox: test keys only)" : ""}. Leave GOODLEAP_BASE_URL unset to use production.</p>
        {gl.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{gl.error}</p>}
        <p className="text-sm text-slate-600">Quotes show GoodLeap&apos;s monthly payment options and a button to email the customer a GoodLeap application (they fill in their own details on GoodLeap&apos;s site). Loans show on the customer and job with their status, checked every hour, and the job has &quot;Mark install complete&quot;.</p>
        {gl.ok && (
          <form action={goodleapCategoryAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Install category for payment options
              <select name="categoryId" defaultValue={glCategory} required className="block rounded-md border border-slate-300 px-2 py-1.5 text-sm">
                <option value="" disabled>Pick one…</option>
                {gl.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Save</button>
            {!glCategory && <span className="text-xs text-amber-800">Pick one so quotes can show payment options (usually Home Improvement).</span>}
          </form>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2"><h2 className="font-semibold text-slate-900">ArcSite (designs → quotes)</h2>
          <span className="ml-auto flex items-center gap-1.5 text-sm">{dot(arc.ok)}{arc.ok ? "Connected" : arc.ok === false ? "Key set, but ArcSite said no" : "Not connected"}</span></div>
        <ul className="text-sm space-y-1">{Object.entries(arc.keys).map(([k, set]) => (
          <li key={k} className="flex items-center gap-2">{dot(set)}<code className="text-xs">{k}</code><span className="text-slate-500">{set ? "set" : "missing"}</span></li>))}</ul>
        {arc.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{arc.error}</p>}
        <p className="text-sm text-slate-600">When a rep saves a design in ArcSite, it shows up here as a draft quote: one quote per ArcSite project, one option per drawing, with ArcSite&apos;s items, prices, costs, discount and tax. The customer is matched by email or phone (or added), and the deal goes to the rep with the same email. If the quote was already sent, it isn&apos;t changed; a note is left instead.</p>
        <p className="text-sm text-slate-600">Webhook address for ArcSite: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all">{SITE}/api/public/arcsite</code> (events: drawing created, drawing updated, proposal status changed).</p>
        <p className="text-sm text-slate-600">CRM → ArcSite: when a sales appointment is booked, the CRM creates the ArcSite project with the customer&apos;s name, phone, email and address, owned by the assigned rep (their CRM email must be their ArcSite login). Drawings saved in that project come back as a quote on the same deal. With no rep yet, or a rep who isn&apos;t an ArcSite user, the project goes to the owner below and moves to the rep once they&apos;re assigned.</p>
        <form action={arcsiteOwnerAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          <label className="text-xs text-slate-600">Default ArcSite project owner (an ArcSite user&apos;s email)<input name="owner" type="email" defaultValue={arcOwner} placeholder="e.g. the office's ArcSite login" className="block w-72 rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
          <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Save</button>
          {!arcOwner && <span className="text-xs text-amber-800">Without this, projects are only made once a rep with an ArcSite login is assigned.</span>}
        </form>
        {arc.ok && (
          <form action={arcsitePullAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Pull a project now (ArcSite project ID or link)<input name="project" required placeholder="e.g. 36029621653385418" className="block w-72 rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Pull into a quote</button>
          </form>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2"><h2 className="font-semibold text-slate-900">Siro (appointment recordings)</h2>
          <span className="ml-auto flex items-center gap-1.5 text-sm">{dot(siro.ok)}{siro.ok ? "Connected" : siro.ok === false ? "Keys set, but Siro said no" : "Not connected"}</span></div>
        <ul className="text-sm space-y-1">{Object.entries(siro.keys).map(([k, set]) => (
          <li key={k} className="flex items-center gap-2">{dot(set)}<code className="text-xs">{k}</code><span className="text-slate-500">{set ? "set" : "missing"}</span></li>))}</ul>
        {siro.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{siro.error}</p>}
        <p className="text-sm text-slate-600">Every sales appointment booked, assigned, moved or cancelled here is sent to Siro, so the rep&apos;s recording links to it. When Siro finishes a recording, its summary and a link to listen show on the customer&apos;s page and in the deal&apos;s activity.</p>
        <p className="text-sm text-slate-600">Recordings received: <b>{recCount}</b>{lastRec && <> · last one {lastRec.createdAt.toLocaleString("en-US", { timeZone: "America/Phoenix", dateStyle: "medium", timeStyle: "short" })}</>}</p>
        <p className="text-sm text-slate-600">Webhook address for Siro: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs select-all">{SITE}/api/public/siro</code></p>
        {siro.ok && (
          <form action={siroPushUpcomingAction} className="border-t border-slate-100 pt-3">
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Send upcoming appointments to Siro</button>
            <span className="ml-2 text-xs text-slate-500">the next 30 days; new ones are sent automatically</span>
          </form>
        )}
      </section>

      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <div className="flex items-center gap-2"><h2 className="font-semibold text-slate-900">HighLevel (texting)</h2>
          <span className="ml-auto flex items-center gap-1.5 text-sm">{dot(ghl.ok)}{ghl.ok ? "Connected" : ghl.ok === false ? "Keys set, but HighLevel said no" : "Not connected"}</span></div>
        <ul className="text-sm space-y-1">{Object.entries(ghl.keys).map(([k, set]) => (
          <li key={k} className="flex items-center gap-2">{dot(set)}<code className="text-xs">{k}</code><span className="text-slate-500">{set ? "set" : "missing"}</span></li>))}</ul>
        {ghl.error && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{ghl.error}</p>}
        <p className="text-sm text-slate-600">Texts go out from your HighLevel sub-account&apos;s number to the matching HighLevel contact (found or created by phone), so they also show in HighLevel&apos;s Conversations. Replies show on each customer&apos;s page and under Customer texts.</p>
        {ghl.ok && <p className="flex items-center gap-2 text-sm">{dot(ghl.readTexts)}{ghl.readTexts ? "Can read conversations (two-way texting works)"
          : <span>Can&apos;t read conversations yet: in HighLevel, edit the Private Integration and tick View Conversations and View Conversation Messages.{ghl.readError ? ` (${ghl.readError})` : ""}</span>}</p>}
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
        {ghl.ok && (
          <form action={testTextAction} className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Send a test text to<input name="to" required placeholder="Your cell, e.g. 602-555-1234" className="block rounded-md border border-slate-300 px-2 py-1.5 text-sm" /></label>
            <button className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white">Send test</button>
          </form>
        )}
      </section>

      <details className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
        <summary className="cursor-pointer flex items-center gap-2"><h2 className="inline font-semibold text-slate-900">RingCentral</h2><span className="text-sm text-slate-500">not used for texting (your RingCentral numbers can&apos;t send texts)</span></summary>
        <div className="flex items-center gap-2"><h3 className="font-medium text-slate-900">Status</h3>
          <span className="ml-auto flex items-center gap-1.5 text-sm">{dot(rc.signIn === "ok" ? true : allKeys ? false : null)}{rc.signIn === "ok" ? "Connected" : allKeys ? "Keys set, but sign-in failed" : "Not connected"}</span></div>
        <ul className="text-sm space-y-1">{Object.entries(rc.keys).map(([k, set]) => (
          <li key={k} className="flex items-center gap-2">{dot(set)}<code className="text-xs">{k}</code><span className="text-slate-500">{set ? "set" : "missing"}</span></li>))}</ul>
        {rc.app && <p className="text-sm text-slate-600">Using the RingCentral app whose Client ID ends in <b>{rc.app}</b>.</p>}
        {rc.from && <p className="text-sm text-slate-600">Texts are sent from <b>{rc.from}</b>.</p>}
        {rc.signIn && rc.signIn !== "ok" && <p className="rounded bg-red-50 px-3 py-2 text-sm text-red-800">{rc.signIn}</p>}
        {!allKeys && <p className="text-sm text-slate-500">Add the missing keys in Netlify → Site configuration → Environment variables, then Deploys → Trigger deploy. Values are never shown here.</p>}
        {nums && "error" in nums && <p className="text-sm text-red-700">Couldn&apos;t list your RingCentral numbers: {nums.error}</p>}
        {nums && "numbers" in nums && (
          <div className="rounded-lg border border-slate-100 p-3 text-sm">
            <p className="text-slate-600">Signed in to RingCentral as <b>{nums.user || "your user"}</b>. Their numbers:</p>
            <ul className="mt-1 space-y-0.5">{nums.numbers.map((n) => (
              <li key={n.number} className="flex items-center gap-2">{dot(n.canText)}<span className="tabular-nums">{n.number}</span><span className="text-xs text-slate-500">{n.usage.replace(/([A-Z])/g, " $1").trim()}</span>
                <span className={`text-xs ${n.canText ? "text-green-700" : "text-slate-400"}`}>{n.canText ? "can send texts" : "can't text"}</span>
                {n.number === rc.from && <span className="rounded bg-violet-100 px-1.5 text-xs text-violet-800">in use</span>}</li>))}
              {!nums.numbers.length && <li className="text-slate-500">No numbers on this user.</li>}</ul>
            {!nums.numbers.some((n) => n.canText && n.number === e164(rc.from)) && (
              <p className="mt-2 text-xs text-amber-800">The FROM number must be one marked &quot;can send texts&quot; on this user. Put one of those in <code>RINGCENTRAL_FROM_NUMBER</code> in Netlify. If none can text, the number needs texting turned on (and TCR registration) in the RingCentral admin portal, or create the JWT under the user who owns the texting number.</p>
            )}
          </div>
        )}
        {rc.signIn === "ok" && <p className="text-xs text-slate-500">If the test says sent but nothing arrives, the number may still need RingCentral&apos;s texting registration (TCR) in the RingCentral admin portal.</p>}
      </details>
    </div>
  );
}
