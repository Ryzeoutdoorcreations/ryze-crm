import Link from "next/link";
import { CHANNELS, MESSAGE_KINDS, VAR_HELP, fillTemplate, messageSettings, type MessageKind } from "@/lib/customer-messages";
import { UPDATE_KINDS, UPDATE_MODES, updateSettings } from "@/lib/customer-updates";
import { textingReady } from "@/lib/texting";
import { emailReady } from "@/lib/email";
import { getSetting } from "@/lib/settings";
import { requireMessagesAdmin, resetCustomerMessageAction, saveCustomerMessagesAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm bg-white";

/** Made-up values so each message shows how it will read. */
const SAMPLE: Record<string, string> = { first: "Maria", day: "Tuesday, December 8", time: "3:00 PM", address: "1234 E Main St, Chandler", rep: "Jake",
  total: "$18,450.00", link: "https://ryzeos.net/c/…", amount: "$9,225.00", method: "card", invoice: "1042", balance: "$9,225.00", eta: "30 minutes", arrival: "3:45 PM",
  repfull: "Jake Morales", title: "Design Consultant", page: "https://ryzeos.net/meet/…" };

export default async function CustomerMessagesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireMessagesAdmin();
  const sp = await searchParams;
  const [all, ups, phone] = await Promise.all([messageSettings(), updateSettings(), getSetting("company.phone")]);
  const sample = { ...SAMPLE, phone };
  const texting = (await textingReady()), email = (await emailReady());

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Customer messages</h1>
        <p className="text-sm text-slate-600">Texts and emails that go to the customer on their own when something happens. Each one goes out once (never twice for the same thing),
          and texts are skipped for anyone who texted STOP.</p>
        <p className="mt-1 text-sm text-slate-600">Texting (HighLevel): <b className={texting ? "text-green-700" : "text-red-700"}>{texting ? "connected" : "not connected"}</b>
          {" "}· Email: <b className={email ? "text-green-700" : "text-red-700"}>{email ? "connected" : "not connected"}</b></p>
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <form action={saveCustomerMessagesAction} className="space-y-3">
        {(Object.keys(MESSAGE_KINDS) as MessageKind[]).map((k) => {
          const m = MESSAGE_KINDS[k], t = all[k];
          return (
            <section key={k} id={k} className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 scroll-mt-20">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-semibold text-slate-900">{m.label}</h2>
                  <p className="text-xs text-slate-500">{m.when}</p>
                </div>
                <select name={`${k}.channel`} defaultValue={t.channel} aria-label={`${m.label}: how to send`} className={`${input} font-medium`}>
                  {Object.entries(CHANNELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <label className="block text-xs text-slate-600">Text message
                <textarea name={`${k}.text`} rows={4} defaultValue={t.text} className={`${input} mt-1 block w-full`} /></label>
              <div className="rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 text-sm text-slate-800 max-w-md"><span className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">Preview</span>{fillTemplate(t.text, k === "portal_welcome" ? { ...sample, link: "https://ryzeos.net/portal/in/…" } : k.startsWith("appt_confirm") ? { ...sample, link: "https://ryzeos.net/a/…" } : sample)}</div>
              {k === "rep_intro" && (
                <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-900">The text includes the rep&apos;s photo (as a picture message) when they have one, and the email shows a card with their
                  photo, title and bio under your wording. Each rep sets theirs in <Link href="/account#profile" className="font-medium underline">My account</Link>; Owners and Admins can set anyone&apos;s in{" "}
                  <Link href="/settings/users" className="font-medium underline">Settings › Users</Link> (Photo &amp; bio for customers).</p>
              )}
              {k === "appt_confirm" && (
                <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-900">Turn these on or off, change the times (9 AM, answer by noon, second try 12:30 PM) and pick which
                  appointments get them in <Link href="/settings/automations#confirmations" className="font-medium underline">Settings › Automations</Link>.</p>
              )}
              <details className="rounded-lg border border-slate-200">
                <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-violet-800">Email wording</summary>
                <div className="space-y-2 border-t border-slate-100 px-3 py-3">
                  <label className="block text-xs text-slate-600">Subject<input name={`${k}.subject`} defaultValue={t.subject} className={`${input} mt-1 block w-full`} /></label>
                  <label className="block text-xs text-slate-600">Message (starts with &quot;Hi {"{first}"},&quot;; a new line starts a new paragraph{m.button ? `; a “${m.button}” button is added` : ""})
                    <textarea name={`${k}.email`} rows={4} defaultValue={t.email} className={`${input} mt-1 block w-full`} /></label>
                </div>
              </details>
              <p className="text-xs text-slate-500">You can use: {m.vars.map((v) => <span key={v} className="mr-2 inline-block max-w-full"><code className="rounded bg-slate-100 px-1">{`{${v}}`}</code> {VAR_HELP[v]}</span>)}</p>
              <button formAction={resetCustomerMessageAction} name="kind" value={k} className="text-xs text-slate-500 underline">Reset wording to the original</button>
            </section>
          );
        })}
        <div className="sticky bottom-20 sm:bottom-4 z-10">
          <button className="w-full sm:w-auto rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white shadow">Save customer messages</button>
        </div>
      </form>

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
        <h2 className="font-semibold text-slate-900">Project updates</h2>
        <p className="text-sm text-slate-600">These go out from the project side: <b>{Object.values(UPDATE_KINDS).join(", ")}</b>. The install message goes out when the rep picks the install date
          (or a crew visit is booked), and again if the date moves. Right now: <b>{UPDATE_MODES[ups.mode]}</b>.</p>
        <Link href="/settings/checklist#customer-updates" className="inline-block text-sm font-medium text-violet-700 hover:underline">Edit project updates ›</Link>
      </section>
    </div>
  );
}
