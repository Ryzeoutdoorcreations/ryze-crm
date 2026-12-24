import Link from "next/link";
import type { DayItem } from "@/lib/my-day";
import { splitDay } from "@/lib/home-board-core";
import { CallButton } from "@/components/call-button";
import { Directions } from "@/components/directions";
import { NextIn } from "@/components/home-next-in";

const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" });
const DOT = { appointment: "bg-violet-500", event: "bg-sky-500", visit: "bg-teal-500", task: "bg-amber-500" };
const Practice = () => <span className="ml-1.5 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">🎓 Practice</span>;

/** Tapping Start opens the big "Yes, start now" screen; once started, the time shows instead. */
function Start({ x, big }: { x: DayItem; big?: boolean }) {
  if (x.startedAt) return <span className={`shrink-0 rounded-full bg-green-100 px-2.5 py-1 text-xs font-semibold text-green-800 ${big ? "self-center" : ""}`}>▶ {time(x.startedAt)}</span>;
  if (!x.startHref) return null;
  return <Link prefetch={false} href={x.startHref} className={`shrink-0 rounded-xl bg-green-600 text-center text-sm font-semibold text-white active:bg-green-800 ${big ? "flex min-h-12 flex-1 items-center justify-center" : "px-3 py-2"}`}>▶ Start</Link>;
}

function Row({ x, faded }: { x: DayItem; faded?: boolean }) {
  return (
    <li className={`flex items-stretch gap-3 ${faded ? "opacity-60" : ""}`}>
      <span className={`w-16 shrink-0 pt-3 text-right text-sm font-semibold tabular-nums ${x.overdue ? "text-red-600" : "text-slate-500"}`}>
        {x.overdue ? "Overdue" : x.timed ? time(x.startAt) : x.kind === "task" ? "Today" : "All day"}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-white pr-3">
        <Link prefetch={false} href={x.href} data-tour={x.practice ? "practice-appt" : undefined} className="min-w-0 flex-1 py-2.5 pl-3">
          <span className="flex items-center gap-2"><span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${DOT[x.kind]}`} />
            <span className="truncate font-medium text-slate-900">{x.title}</span>{x.practice && <Practice />}</span>
          <span className="block truncate text-sm text-slate-500">{x.sub}</span></Link>
        {!faded && <Start x={x} />}
      </span>
    </li>
  );
}

/** What's next with one-tap Call, Directions and Start, then the rest of the day (David 2026-12-22). */
export function HomeMyDay({ items, now }: { items: DayItem[]; now: Date }) {
  const { next, rest, earlier } = splitDay(items, now);
  const button = "flex min-h-12 flex-1 items-center justify-center rounded-xl bg-slate-100 text-sm font-semibold text-slate-900 hover:bg-slate-200";
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <section className="min-w-0 space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">My day</h2>
        {next ? (
          <div className="rounded-2xl border-2 border-violet-300 bg-violet-50 p-4">
            <p className="flex justify-between gap-3 text-sm"><span className="font-semibold text-violet-800"><NextIn at={next.startAt.toISOString()} end={next.endAt.toISOString()} /></span>
              <span className="tabular-nums text-slate-600">{time(next.startAt)}</span></p>
            <Link prefetch={false} href={next.href} data-tour={next.practice ? "practice-appt" : undefined} className="mt-1 block">
              <span className="block text-xl font-bold leading-snug text-slate-900">{next.title}{next.practice && <Practice />}</span>
              <span className="block text-sm text-slate-600">{next.sub}</span></Link>
            <div className="mt-3 flex gap-2">
              {next.phone && <CallButton phone={next.phone.replace(/[^\d+]/g, "")} customerId={next.customerId} className={button}>Call</CallButton>}
              {next.address && <Directions address={next.address} className={button}>Directions</Directions>}
              {next.startedAt || next.startHref ? <Start x={next} big /> : next.kind === "appointment" ? null : <Link prefetch={false} href={next.href} className={button}>Open</Link>}
            </div>
          </div>
        ) : <p className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-600">Nothing else on the clock today.</p>}
      </section>
      {(rest.length > 0 || earlier.length > 0) && (
        <section className="min-w-0 space-y-3">
          {rest.length > 0 && <><h2 className="text-lg font-semibold text-slate-900">Rest of day</h2><ul className="space-y-2">{rest.map((x) => <Row key={x.key} x={x} />)}</ul></>}
          {earlier.length > 0 && <><h3 className="text-sm font-semibold text-slate-600">Earlier today</h3><ul className="space-y-2">{earlier.map((x) => <Row key={x.key} x={x} faded />)}</ul></>}
        </section>)}
    </div>
  );
}
