import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ymd } from "@/lib/day-map";
import { formWhen } from "@/lib/calendar-items";
import { openMeeting, teamByRole } from "@/lib/meetings";
import { canHostMeetings } from "@/lib/meetings-core";
import { MeetingForm } from "@/components/meetings/meeting-form";
import { PeoplePicker } from "@/components/meetings/people-picker";
import { RepeatFields } from "@/components/meetings/repeat-fields";

const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";
const lab = "block space-y-1 text-sm font-medium text-slate-700";

/** Schedule a video meeting, change one (?id=), or meet right now (?now=1). */
export default async function NewMeeting({ searchParams }: { searchParams: Promise<{ id?: string; now?: string; day?: string; scope?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const x = sp.id ? await openMeeting(s, sp.id) : null;
  if (sp.id && (!x?.access.manage || x.m.status !== "scheduled")) notFound();
  if (!sp.id && !canHostMeetings(s.user.role.key)) redirect("/meetings");
  const m = x?.m ?? null, now = sp.now === "1" && !m, following = sp.scope === "following" && !!m?.seriesId;
  const today = ymd(new Date());
  const nextHour = String(Math.min(new Date(Date.now() - 7 * 3600_000).getUTCHours() + 1, 22)).padStart(2, "0");
  const w = m ? formWhen({ ...m, allDay: false }) : { day: /^\d{4}-\d{2}-\d{2}$/.test(sp.day ?? "") && sp.day! >= today ? sp.day! : today, start: `${nextHour}:00`, end: `${nextHour}:30` };
  const tick = (name: string, on: boolean, label: string, hint: string) => (
    <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3"><input type="checkbox" name={name} value="1" defaultChecked={on} className="mt-0.5 h-5 w-5 shrink-0 accent-violet-700" />
      <span><span className="block text-base font-medium text-slate-900">{label}</span><span className="block text-sm text-slate-600">{hint}</span></span></label>);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href={m ? `/meetings/${m.id}` : "/meetings"} className="text-sm text-violet-700 hover:underline">← {m ? m.title : "Video meetings"}</Link>
      <h1 className="text-2xl font-bold text-slate-900">{now ? "Meet now" : m ? (following ? "Change this and later meetings" : "Change meeting") : "Schedule a video meeting"}</h1>
      <MeetingForm button={now ? "Start and call them in" : m ? "Save changes" : "Schedule meeting"}>
        {m && <input type="hidden" name="id" value={m.id} />}{now && <input type="hidden" name="now" value="1" />}{following && <input type="hidden" name="scope" value="following" />}
        <label className={lab}><span>Meeting name{now && <span className="font-normal text-slate-500"> (optional)</span>}</span><input name="title" required={!now} maxLength={120} defaultValue={m?.title} placeholder="e.g. Monday sales meeting" className={field} /></label>
        {!now && (<>
          {m ? (following ? <p className="text-sm text-slate-600">Each meeting keeps its own date.</p> : <label className={lab}><span>Date</span><input type="date" name="day" defaultValue={w.day} min={today} required className={field} /></label>)
            : <RepeatFields day={w.day} today={today} field={field} lab={lab} />}
          <div className="grid grid-cols-2 gap-3">
            <label className={lab}><span>Starts</span><input type="time" name="start" defaultValue={w.start} step={300} required className={field} /></label>
            <label className={lab}><span>Ends</span><input type="time" name="end" defaultValue={w.end} step={300} required className={field} /></label>
          </div></>)}
        <PeoplePicker groups={await teamByRole()} picked={m?.invites.map((i) => i.userId)} hostId={m?.hostId ?? s.user.id} label={now ? "Who to call in" : "Who's invited"} />
        {!now && <label className={lab}><span>Agenda <span className="font-normal text-slate-500">(optional)</span></span><textarea name="agenda" rows={3} maxLength={4000} defaultValue={m?.agenda ?? ""} className={field} /></label>}
        {tick("record", m?.record ?? true, "Save a transcript", "Writes down what everyone says, and Onyx turns it into a summary and action items. Video isn't saved. Everyone sees that it's on.")}
        {!now && tick("shareRecording", m?.shareRecording ?? false, "Let everyone invited read the transcript", "Otherwise only the host and the Owner can. Everyone invited gets the written recap either way.")}
      </MeetingForm>
    </div>
  );
}
