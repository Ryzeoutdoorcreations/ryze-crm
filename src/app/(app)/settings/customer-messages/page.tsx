import Link from "next/link";
import { CHANNELS, MESSAGE_KINDS, MESSAGE_SAMPLE as SAMPLE, VAR_HELP, fillTemplate, messageSettings, type MessageKind } from "@/lib/customer-messages";
import { UPDATE_KINDS, UPDATE_MODES, updateSettings } from "@/lib/customer-updates";
import { textingReady } from "@/lib/texting";
import { emailReady } from "@/lib/email";
import { getSetting } from "@/lib/settings";
import { storyVideo } from "@/lib/text-media";
import { StoryVideoInput } from "@/components/story-video-input";
import { removeStoryVideoAction, requireMessagesAdmin, resetCustomerMessageAction, saveCustomerMessagesAction, saveStoryVideoAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm bg-white";


export default async function CustomerMessagesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireMessagesAdmin();
  const sp = await searchParams;
  const [all, ups, phone, story, storyWording] = await Promise.all([messageSettings(), updateSettings(), getSetting("company.phone"), storyVideo(), getSetting("texts.storyText")]);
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

      <section id="story" className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 scroll-mt-20">
        <div>
          <h2 className="font-semibold text-slate-900">🎬 Company story video</h2>
          <p className="text-sm text-slate-600">Staff send it with the <b>Company story</b> button in a customer&apos;s texts. The video itself goes in the text, not a link. It never goes out on its own.</p>
        </div>
        {story ? <div className="flex flex-wrap items-end gap-3">
          <video src={story.url} controls playsInline preload="metadata" className="max-h-64 max-w-full rounded-lg bg-slate-900" />
          <form action={removeStoryVideoAction}><button className="text-xs text-slate-500 underline">Remove video</button></form>
        </div> : <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">No video yet, so the button is hidden.</p>}
        <form action={saveStoryVideoAction} className="space-y-3">
          <div className="text-xs text-slate-600">{story ? "Replace it with" : "Add the video"} (MP4, under 0.95 MB, about 20 to 30 seconds: phone carriers block bigger ones)
            <div className="mt-1"><StoryVideoInput /></div></div>
          <label className="block text-xs text-slate-600">Message sent with it ({"{first}"} = their first name)
            <textarea name="storyText" rows={2} maxLength={1000} defaultValue={storyWording} className={`${input} mt-1 block w-full`} /></label>
          <button className="rounded-lg bg-violet-700 px-4 py-2 text-sm font-semibold text-white">Save company story</button>
        </form>
      </section>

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
              <div className="whitespace-pre-line rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 text-sm text-slate-800 max-w-md"><span className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">Preview</span>{fillTemplate(t.text, k === "portal_welcome" ? { ...sample, link: "https://ryzeos.net/portal/in/…" } : k.startsWith("appt_confirm") ? { ...sample, link: "https://ryzeos.net/a/…" } : sample)}</div>
              {k === "rep_intro" && (
                <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-900">The text includes the rep&apos;s photo (as a picture message) when they have one, and the email shows a card with their
                  photo, title and bio under your wording. Each rep sets theirs in <Link href="/account#profile" className="font-medium underline">My account</Link>; Owners and Admins can set anyone&apos;s in{" "}
                  <Link href="/settings/users" className="font-medium underline">Settings › Users</Link> (Photo &amp; bio for customers).</p>
              )}
              {k === "appt_confirm" && (
                <p className="rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-900">Turn these on or off, change the times (9 AM, answer by noon, second try 12:30 PM), the arrival window and pick which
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
