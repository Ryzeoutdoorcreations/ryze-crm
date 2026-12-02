import Link from "next/link";
import { db } from "@/lib/db";
import { CopyLink } from "@/components/copy-link";
import { DELAYS, feedUrl, reviewConnection, reviewHookUrl, reviewSettings, reviewStatusLabel } from "@/lib/reviews";
import { sampleReviewCard } from "@/lib/review-posts";
import { stars } from "@/lib/review-card";
import { ReviewCardView } from "@/components/chat/review-card";
import { requireReviewsAdmin, saveReviewSettingsAction, sendTestReviewAction } from "./actions";

export const dynamic = "force-dynamic";

const input = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";
const TONE = { green: "bg-green-500", amber: "bg-amber-400", red: "bg-red-500", slate: "bg-slate-300" } as const;
const when = (d: Date) => d.toLocaleString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default async function ReviewsSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const session = await requireReviewsAdmin();
  const sp = await searchParams;
  const [settings, conn, recent, optedOut, reviews] = await Promise.all([reviewSettings(), reviewConnection(),
    db.reviewRequest.findMany({ orderBy: { createdAt: "desc" }, take: 25, include: { customer: { select: { id: true, displayName: true } }, job: { select: { id: true, number: true } } } }),
    db.customer.count({ where: { reviewOptOut: true } }),
    db.review.findMany({ orderBy: { reviewedAt: "desc" }, take: 10, include: { customer: { select: { id: true, displayName: true } } } })]);
  const hook = reviewHookUrl();
  const feed = feedUrl();

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Google reviews</h1>
        <p className="text-sm text-slate-600">When a job is marked complete (the crew&apos;s Job complete button, or the job moving to Completed), the customer is handed to
          {" "}<b>NiceJob</b>, and NiceJob sends them your Google review link. Each job asks once. Customers switched off on their page never get one.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className="space-y-1 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">NiceJob connection</h2>
        <p className="flex items-center gap-2 text-sm">
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${conn.connected ? "bg-green-500" : "bg-red-500"}`} />
          {conn.mode === "push" ? <span><b className="text-green-700">Connected</b>: RyzeOS sends each request straight to your Zapier hook.</span>
            : conn.connected ? <span><b className="text-green-700">Connected</b>: Zapier last checked {when(conn.lastPolledAt!)}.</span>
            : <span><b className="text-red-700">Not connected yet.</b> {conn.lastPolledAt ? `Zapier last checked ${when(conn.lastPolledAt)}.` : "Zapier hasn't checked in yet."} Requests wait up to 7 days for it.</span>}
        </p>
        {conn.badHook && <p className="text-sm text-red-700">NICEJOB_ZAPIER_HOOK_URL is set in Netlify but isn&apos;t a Zapier hook address (it should start with https://hooks.zapier.com/).</p>}
      </section>

      <form action={saveReviewSettingsAction} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center justify-between gap-3">
          <span><span className="block font-semibold text-slate-900">Send review requests automatically</span>
            <span className="block text-xs text-slate-500">Off = nothing goes to NiceJob, for anyone.</span></span>
          <input type="checkbox" name="enabled" defaultChecked={settings.enabled} className="h-6 w-6 accent-violet-700" />
        </label>
        <label className="block text-sm text-slate-700">When to send, after the job is completed
          <select name="delayHours" defaultValue={settings.delayHours} className={`${input} mt-1 block w-full sm:w-64`}>
            {DELAYS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
          </select>
          <span className="mt-1 block text-xs text-slate-500">A short wait lets the crew finish cleanup and the customer see the finished yard first. NiceJob may add its own wait on top (set in NiceJob).</span>
        </label>
        <label className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <span><span className="block font-semibold text-slate-900">Post new 5-star reviews in #general</span>
            <span className="block text-xs text-slate-500">Everyone sees a ⭐ card in Messages with the review, the rep and the crew. Needs the second Zap below.</span></span>
          <input type="checkbox" name="postFiveStars" defaultChecked={settings.postFiveStars} className="h-6 w-6 accent-violet-700" />
        </label>
        <p className="text-xs text-slate-500">{optedOut} customer{optedOut === 1 ? " is" : "s are"} switched off. To switch someone off, open their page and tap <b>Don&apos;t send review request</b>.</p>
        <button className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white">Save</button>
      </form>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Connect NiceJob (through Zapier)</h2>
        <p className="text-sm text-slate-600">NiceJob only opens its own connection to approved software partners, so RyzeOS talks to it through <b>Zapier</b>, which has a NiceJob app.
          In Zapier, make a Zap with these two steps:</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li><b>Trigger:</b> Webhooks by Zapier → <b>Retrieve Poll</b>. URL: the link below. Deduplication key: <code className="rounded bg-slate-100 px-1">id</code>.</li>
          <li><b>Action:</b> NiceJob → <b>Enroll Contact</b> (campaign Get Reviews). Map Email, Phone Number, First Name and Last Name.</li>
        </ol>
        <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-2">
          <code className="min-w-0 flex-1 truncate text-xs text-slate-700">{feed.replace(/key=.*/, "key=••••••••")}</code>
          <CopyLink text={feed} label="Copy link" className="shrink-0 rounded-md bg-violet-700 px-3 py-1 text-sm font-medium text-white" />
        </div>
        <p className="text-xs text-slate-500">Keep this link private. On a paid Zapier plan you can instead use a <b>Catch Hook</b> trigger and put its address in Netlify as
          {" "}<code className="rounded bg-slate-100 px-1">NICEJOB_ZAPIER_HOOK_URL</code>; then requests go out the moment they are due.</p>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">New reviews → RyzeOS (second Zap)</h2>
        <p className="text-sm text-slate-600">So RyzeOS hears about new reviews (for #general and the Reviews report), make one more Zap:</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
          <li><b>Trigger:</b> NiceJob → <b>Review Created or Updated</b>.</li>
          <li><b>Action:</b> Webhooks by Zapier → <b>POST</b>. URL: the link below. Payload type: <b>json</b>. Data: <code className="rounded bg-slate-100 px-1">id</code>, <code className="rounded bg-slate-100 px-1">rating</code>,
            {" "}<code className="rounded bg-slate-100 px-1">name</code>, <code className="rounded bg-slate-100 px-1">text</code>, <code className="rounded bg-slate-100 px-1">source</code>, <code className="rounded bg-slate-100 px-1">email</code>, picked from the NiceJob review.</li>
        </ol>
        <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-2">
          <code className="min-w-0 flex-1 truncate text-xs text-slate-700">{hook.replace(/key=.*/, "key=••••••••")}</code>
          <CopyLink text={hook} label="Copy link" className="shrink-0 rounded-md bg-violet-700 px-3 py-1 text-sm font-medium text-white" />
        </div>
        <details className="rounded-lg border border-slate-200">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-violet-800">What the #general card looks like</summary>
          <div className="flex justify-center border-t border-slate-100 bg-slate-50 p-3"><ReviewCardView card={sampleReviewCard(session.user.name)} /></div>
        </details>
        {reviews.length > 0 ? (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">{reviews.map((r) => (
            <li key={r.id} className="px-3 py-2">
              <span className="text-amber-500">{stars(r.rating)}</span> <b className="text-slate-900">{r.reviewerName ?? "Someone"}</b>
              <span className="text-slate-500">{r.source ? ` · ${r.source}` : ""} · {when(r.reviewedAt)}{r.postedAt ? " · posted in #general" : ""}</span>
              {r.customer ? <Link href={`/customers/${r.customer.id}`} className="ml-1 text-violet-700 hover:underline">{r.customer.displayName}</Link> : <span className="ml-1 text-slate-400">(no customer match)</span>}
              {r.text && <p className="line-clamp-2 text-slate-600">{r.text}</p>}
            </li>))}</ul>
        ) : <p className="text-xs text-slate-500">No reviews received yet.</p>}
      </section>

      <form action={sendTestReviewAction} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Send a test</h2>
        <p className="text-sm text-slate-600">Sends one review request to you through Zapier and NiceJob, so you can see it work (and gives Zapier a sample to map fields from).</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input name="name" placeholder="Name" defaultValue={session.user.name} className={`${input} sm:w-48`} />
          <input name="email" type="email" required placeholder="Email" defaultValue={session.user.email ?? ""} className={`${input} min-w-0 flex-1`} />
          <button className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium">Send test</button>
        </div>
      </form>

      <section>
        <h2 className="mb-1 px-1 text-sm font-semibold text-slate-500">Recent review requests <span className="font-normal text-slate-400">{recent.length}</span></h2>
        {recent.length ? (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-sm">{recent.map((r) => {
            const st = reviewStatusLabel(r);
            return (
              <li key={r.id} className="flex items-start gap-3 px-4 py-3">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${TONE[st.tone]}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-slate-900">
                    {r.test ? `Test · ${r.testEmail}` : r.customer ? <Link href={`/customers/${r.customer.id}`} className="hover:underline">{r.customer.displayName}</Link> : "Customer removed"}
                    {r.job && <Link href={`/jobs/${r.job.id}`} className="ml-1.5 font-normal text-slate-500 hover:underline">Job #{r.job.number}</Link>}
                  </span>
                  <span className="block text-slate-500">{st.text}</span>
                </span>
                <span className="shrink-0 text-xs text-slate-400">{when(r.createdAt)}</span>
              </li>);
          })}</ul>
        ) : <p className="px-1 text-sm text-slate-500">None yet. The first one goes out when a job is completed.</p>}
      </section>
    </div>
  );
}
