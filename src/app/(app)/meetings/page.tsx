import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ymd } from "@/lib/day-map";
import { pastMeetings, upcomingMeetings } from "@/lib/meetings";
import { canHostMeetings } from "@/lib/meetings-core";
import { JoinButton } from "@/components/meetings/join-button";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dayName = (d: Date) => { const day = ymd(d), today = ymd(new Date()), tomorrow = ymd(new Date(Date.now() + 86_400_000));
  return day === today ? "Today" : day === tomorrow ? "Tomorrow" : d.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "short", day: "numeric" }); };

/** Video meetings: what's coming up, and past ones with their transcript and recap. */
export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const sp = await searchParams;
  const past = sp.tab === "past", q = (sp.q ?? "").trim().slice(0, 80);
  const host = canHostMeetings(s.user.role.key);
  const [soon, old] = await Promise.all([past ? [] : upcomingMeetings(s), past ? pastMeetings(s, q) : []]);
  const names = (m: { host: { id: string; name: string }; invites: { user: { id: string; name: string } }[] }) => {
    const l = [m.host, ...m.invites.map((i) => i.user)].map((u) => (u.id === s.user.id ? "You" : u.name.split(" ")[0]));
    return l.length > 5 ? `${l.slice(0, 4).join(", ")} and ${l.length - 4} more` : l.join(", ");
  };
  const byDay = new Map<string, typeof soon>();
  for (const m of soon) { const k = m.status === "live" ? "On now" : dayName(m.startAt); byDay.set(k, [...(byDay.get(k) ?? []), m]); }
  const days = [...byDay].sort(([a], [b]) => Number(b === "On now") - Number(a === "On now"));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="w-full text-2xl font-bold text-slate-900 sm:mr-auto sm:w-auto">Video meetings</h1>
        {host && <>
          <Link href="/meetings/new?now=1" className="flex-1 rounded-xl border border-violet-300 bg-white px-4 text-center sm:flex-none py-2.5 text-sm font-semibold text-violet-800">Meet now</Link>
          <Link href="/meetings/new" className="flex-1 rounded-xl bg-violet-700 px-4 py-2.5 text-center text-sm font-semibold text-white sm:flex-none">Schedule</Link></>}
      </div>
      <nav className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {[["", "Coming up"], ["past", "Past"]].map(([k, l]) => <Link key={k} href={k ? "/meetings?tab=past" : "/meetings"} aria-current={past === !!k ? "page" : undefined} className="flex-1 rounded-lg px-3 py-2 text-center text-sm text-slate-600 aria-[current=page]:bg-white aria-[current=page]:font-semibold aria-[current=page]:text-slate-900 aria-[current=page]:shadow-sm">{l}</Link>)}
      </nav>

      {!past && days.map(([d, list]) => (
        <section key={d} className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-600">{d}</h2>
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">{list.map((m) => {
            const live = m.status === "live", near = live || m.startAt.getTime() - Date.now() < 15 * 60_000;
            return (
              <li key={m.id} className="flex items-center gap-3 p-4">
                <Link href={`/meetings/${m.id}`} className="min-w-0 flex-1">
                  <span className={`block text-sm font-semibold tabular-nums ${live ? "text-green-700" : "text-violet-700"}`}>{live ? "On now" : `${time(m.startAt)} – ${time(m.endAt)}`}</span>
                  <span className="block truncate font-medium text-slate-900">{m.title}</span>
                  <span className="block truncate text-sm text-slate-500">{names(m)}</span></Link>
                {near && <JoinButton id={m.id} className="shrink-0 rounded-xl bg-green-600 px-5 py-3 font-semibold text-white">Join</JoinButton>}
              </li>);
          })}</ul>
        </section>))}
      {!past && !soon.length && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center"><p className="text-3xl" aria-hidden>📹</p><p className="mt-2 font-medium text-slate-900">No meetings coming up</p>
          <p className="text-sm text-slate-600">{host ? "Schedule one, or tap Meet now to call people in right away." : "When someone invites you to one, it shows up here."}</p></div>)}

      {past && (
        <form className="flex gap-2"><input type="hidden" name="tab" value="past" /><input type="search" name="q" defaultValue={q} placeholder="Find a past meeting" aria-label="Find a past meeting" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base" /></form>)}
      {past && (old.length ? (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">{old.map((m) => {
          const mine = m.hostId === s.user.id || s.user.role.key === "owner";
          const tag = m.status === "scheduled" ? ["Nobody joined", "bg-slate-100 text-slate-600"] : m.recapSentAt ? ["Recap sent", "bg-green-100 text-green-800"]
            : !mine ? null : m.recapStatus === "ready" ? ["Recap ready to check", "bg-violet-100 text-violet-800"] : ["waiting", "writing"].includes(m.recapStatus) ? ["Onyx is writing it up", "bg-amber-100 text-amber-900"] : m.recapStatus === "failed" ? ["Recap didn't finish", "bg-red-100 text-red-800"] : null;
          return (
            <li key={m.id}><Link href={`/meetings/${m.id}`} className="block p-4">
              <span className="flex items-start gap-2"><span className="min-w-0 flex-1 truncate font-medium text-slate-900">{m.title}</span>{tag && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${tag[1]}`}>{tag[0]}</span>}</span>
              <span className="block text-sm text-slate-500">{(m.startedAt ?? m.startAt).toLocaleDateString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" })}, {time(m.startedAt ?? m.startAt)} · {names(m)}</span></Link></li>);
        })}</ul>
      ) : <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-slate-600">{q ? "No past meetings with that name." : "Past meetings show up here with their transcript and recap."}</p>)}
    </div>
  );
}
