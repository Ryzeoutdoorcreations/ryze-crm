import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { db } from "@/lib/db";
import { whenLabel } from "@/lib/calendar-items";
import { NOT_SET_UP, openMeeting } from "@/lib/meetings";
import { dailyReady } from "@/lib/daily";
import { planChannels, taskPeople } from "@/lib/meetings-recap";
import type { Recap } from "@/lib/meetings-core";
import { shortDay } from "@/lib/time-off-repeat";
import { JoinButton } from "@/components/meetings/join-button";
import { RecapReview } from "@/components/meetings/recap-review";
import { KeepChecking } from "@/components/meetings/watch";
import { cancelMeetingAction, deleteMeetingAction, endMeetingAction, retryRecapAction } from "../actions";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const card = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5";
const mins = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} hr ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);

export default async function MeetingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ join?: string; error?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const [{ id }, sp] = [await params, await searchParams];
  const x = await openMeeting(s, id);
  if (!x) return (
    <div className="mx-auto max-w-xl space-y-3"><Link href="/meetings" className="text-sm text-violet-700 hover:underline">← Video meetings</Link>
      <p className={card}>This meeting isn&apos;t there, or you&apos;re not on its list. Ask the host to invite you.</p></div>);
  const { m, access } = x;
  const open = m.status === "scheduled" || m.status === "live", ended = m.status === "ended";
  const recap = access.recap ? (m.recap as unknown as Recap | null) : null;
  const drafting = access.manage && m.recapStatus === "ready" && !m.recapSentAt;
  const [ready, recordings, actions, people, channels] = await Promise.all([
    dailyReady(), access.recording ? db.meetingRecording.findMany({ where: { meetingId: id, ready: true }, orderBy: { startedAt: "asc" } }) : [],
    recap ? db.meetingAction.findMany({ where: { meetingId: id }, orderBy: { order: "asc" } }) : [], drafting ? taskPeople() : [], drafting ? planChannels(s.user.id) : [] ]);
  const [names, tasks, posted] = await Promise.all([
    db.user.findMany({ where: { id: { in: actions.flatMap((a) => a.assigneeIds) } }, select: { id: true, name: true } }).then((l) => new Map(l.map((u) => [u.id, u.name]))),
    db.task.findMany({ where: { id: { in: actions.flatMap((a) => a.taskId ?? []) } }, select: { id: true, completedAt: true } }).then((l) => new Map(l.map((t) => [t.id, !!t.completedAt]))),
    access.manage && m.recapSentAt && recap?.plans.length ? db.chatChannel.findMany({ where: { id: { in: recap.plans.map((p) => p.channelId) } }, select: { id: true, name: true } }) : [] ]);
  const waiting = ended && (["waiting", "writing"].includes(m.recapStatus) || (access.recording && !m.recordingsDone));
  const list = (title: string, items: string[]) => items.length > 0 && <div><h3 className="font-semibold text-slate-900">{title}</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">{items.map((t, i) => <li key={i}>{t}</li>)}</ul></div>;
  const notes = recap && (<>
    {recap.topics.map((t, i) => <div key={i}><h3 className="font-semibold text-slate-900">{t.title}</h3><ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">{t.points.map((p, n) => <li key={n}>{p}</li>)}</ul></div>)}
    {list("Decided", recap.decisions)}{list("Still open", recap.questions)}</>);
  const pop = (label: string, title: string, body: React.ReactNode) => (
    <details className="confirm-pop"><summary className="cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-700">{label}</summary>
      <div className="confirm-pop-panel space-y-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-xl"><p className="text-base font-semibold text-slate-900">{title}</p>{body}</div></details>);
  const red = "w-full rounded-xl bg-red-600 px-4 py-3 font-semibold text-white";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {waiting && <KeepChecking />}{m.status === "live" && <KeepChecking seconds={30} />}
      <Link href={ended ? "/meetings?tab=past" : "/meetings"} className="text-sm text-violet-700 hover:underline">← Video meetings</Link>
      {sp.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{sp.error}</p>}
      <section className={`${card} space-y-4`}>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{m.title}</h1>
          <p className="mt-1 text-slate-600">{ended && m.startedAt ? `${whenLabel({ startAt: m.startedAt, endAt: m.endedAt ?? m.startedAt, allDay: false })}` : whenLabel({ ...m, allDay: false })}</p>
          {m.status === "cancelled" && <p className="mt-1 font-medium text-red-700">Cancelled</p>}
          {m.status === "live" && <p className="mt-1 font-medium text-green-700">On now{m.startedAt ? `, started ${time(m.startedAt)}` : ""}</p>}
        </div>
        {open && (ready ? <JoinButton id={m.id} auto={sp.join === "1"} className="w-full rounded-xl bg-green-600 px-4 py-4 text-lg font-semibold text-white">Join video meeting</JoinButton>
          : <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{NOT_SET_UP}</p>)}
        {open && m.record && <p className="text-sm text-slate-600">This meeting is recorded, and Onyx writes up the action items after.</p>}
        <div><p className="text-sm font-semibold text-slate-900">{ended ? "Who came" : "Invited"}</p>
          <p className="mt-1 text-slate-700">{[`${m.host.name} (host)`, ...m.invites.filter((i) => !ended || i.joinedAt).map((i) => i.user.name)].join(", ")}</p>
          {ended && m.invites.some((i) => !i.joinedAt) && <p className="mt-1 text-sm text-slate-500">Didn&apos;t join: {m.invites.filter((i) => !i.joinedAt).map((i) => i.user.name).join(", ")}</p>}</div>
        {m.agenda && <div><p className="text-sm font-semibold text-slate-900">Agenda</p><p className="mt-1 whitespace-pre-wrap text-slate-700">{m.agenda}</p></div>}
        {access.manage && m.status === "scheduled" && (
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <Link href={`/meetings/new?id=${m.id}`} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">Change</Link>
            {m.seriesId && <Link href={`/meetings/new?id=${m.id}&scope=following`} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700">Change this and later</Link>}
            {pop("Cancel meeting", `Cancel ${m.title}?`, <><p className="text-slate-600">Everyone invited is told.</p>
              <form action={cancelMeetingAction}><input type="hidden" name="id" value={m.id} /><button className={red}>Cancel this meeting</button></form>
              {m.seriesId && <form action={cancelMeetingAction}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="scope" value="following" /><button className={red}>Cancel this and all later ones</button></form>}</>)}
          </div>)}
        {access.manage && m.status === "live" && <div className="border-t border-slate-100 pt-4">{pop("End for everyone", "End the meeting for everyone?", <form action={endMeetingAction}><input type="hidden" name="id" value={m.id} /><button className={red}>End meeting</button></form>)}</div>}
      </section>

      {ended && access.recording && m.record && (
        <section className={`${card} space-y-3`}>
          <h2 className="text-lg font-semibold text-slate-900">Recording</h2>
          {recordings.map((r, i) => (
            <div key={r.id} className="space-y-1.5">
              {recordings.length > 1 && <p className="text-sm font-medium text-slate-700">Part {i + 1}, {time(r.startedAt)}</p>}
              <video controls playsInline preload="metadata" src={`/api/meetings/${m.id}/recording/${r.id}`} className="aspect-video w-full rounded-xl bg-black" data-testid="recording" />
              <p className="text-sm text-slate-500">{mins(r.duration)}</p>
            </div>))}
          {!recordings.length && <p className="text-slate-600">{m.recordingsDone ? "No recording came back from this meeting." : "The recording is being saved. It usually takes a few minutes and shows up here by itself."}</p>}
        </section>)}

      {ended && (
        <section className={`${card} space-y-5`}>
          <h2 className="text-lg font-semibold text-slate-900">✨ Onyx&apos;s recap</h2>
          {!access.recap && <p className="text-slate-600">{m.record ? `The recap shows up here once ${m.host.name} sends it.` : "This meeting wasn't recorded, so there's no recap."}</p>}
          {access.manage && ["waiting", "writing"].includes(m.recapStatus) && <p className="text-slate-600">Onyx is going through what was said. You&apos;ll get an alert when it&apos;s ready to check.</p>}
          {access.manage && m.recapStatus === "skipped" && <p className="text-slate-600">{m.recapError ?? "This meeting wasn't recorded, so there's no recap."}</p>}
          {access.manage && m.recapStatus === "failed" && <div className="space-y-3"><p className="text-red-800">{m.recapError}</p><form action={retryRecapAction}><input type="hidden" name="id" value={m.id} /><button className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white">Try again</button></form></div>}
          {recap && drafting && (<>
            <p className="rounded-xl bg-violet-50 px-4 py-3 text-sm text-violet-950">Nothing has gone out yet. Fix anything Onyx got wrong, then tap Send.</p>
            <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer font-medium text-slate-900">What was covered</summary><div className="mt-3 space-y-4">{notes}</div></details>
            <RecapReview id={m.id} summary={recap.summary} plans={recap.plans} people={people} channels={channels}
              actions={actions.map((a) => ({ id: a.id, title: a.title, detail: a.detail, dueDay: a.dueDay, assigneeIds: a.assigneeIds, done: !!a.taskId }))} />
          </>)}
          {recap && !drafting && m.recapSentAt && (<>
            <p className="whitespace-pre-wrap text-slate-800">{recap.summary}</p>
            {actions.length > 0 && <div><h3 className="font-semibold text-slate-900">Action items</h3>
              <ul className="mt-1 divide-y divide-slate-100">{actions.map((a) => {
                const done = a.taskId ? tasks.get(a.taskId) : false, mine = a.assigneeIds.includes(s.user.id);
                const body = <><span aria-hidden className={done ? "text-green-600" : "text-slate-400"}>{done ? "✓" : "○"}</span><span className="min-w-0"><span className={`block ${done ? "text-slate-500 line-through" : "font-medium text-slate-900"}`}>{a.title}</span>
                  <span className="block text-sm text-slate-500">{[a.assigneeIds.map((p) => (p === s.user.id ? "You" : names.get(p) ?? "Someone")).join(", ") || "Nobody assigned", a.dueDay && `due ${shortDay(a.dueDay)}`].filter(Boolean).join(" · ")}</span></span></>;
                return <li key={a.id}>{a.taskId && tasks.has(a.taskId) && (mine || access.manage) && can(s.perms, "scheduling") ? <Link href={`/schedule/item/task/${a.taskId}`} className="flex gap-3 py-2.5">{body}</Link> : <div className="flex gap-3 py-2.5">{body}</div>}</li>;
              })}</ul></div>}
            {notes}
            {posted.length > 0 && <div><h3 className="font-semibold text-slate-900">Team plans posted</h3>{posted.map((c) => <Link key={c.id} href={`/messages/${c.id}`} className="mt-1 block text-violet-700 hover:underline">#{c.name}</Link>)}</div>}
          </>)}
          {access.recording && m.transcript && <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer font-medium text-slate-900">Everything that was said</summary><div className="mt-3 max-h-96 space-y-2 overflow-y-auto text-sm text-slate-700">{m.transcript.split("\n").map((l, i) => { const n = l.indexOf(": "); return <p key={i}><b>{l.slice(0, n)}</b>{l.slice(n)}</p>; })}</div></details>}
        </section>)}

      {ended && s.user.role.key === "owner" && <div className="flex justify-end">{pop("Delete meeting", "Delete this meeting for good?", <><p className="text-slate-600">The recording, transcript and recap are erased and can&apos;t be brought back. Tasks already sent stay.</p><form action={deleteMeetingAction}><input type="hidden" name="id" value={m.id} /><button className={red}>Yes, delete it</button></form></>)}</div>}
    </div>
  );
}
