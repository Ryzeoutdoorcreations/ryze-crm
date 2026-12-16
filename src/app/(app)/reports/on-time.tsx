/** Reports > On time: when reps tapped "Start appointment" compared with the booked time (David 2026-12-16). */
import Link from "next/link";
import { onTimeReport } from "@/lib/on-time-report";
import { lateTone, lateWords, mapLink, ON_TIME_GRACE_MIN } from "@/lib/appointment-start";
import type { ReportPeriod } from "@/lib/reports";
import { Card, Empty, Note, Row, Stat, Stats, Table } from "./ui";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
const dayTime = (d: Date) => d.toLocaleString("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

export async function OnTimeSection({ p, repId }: { p: ReportPeriod; repId?: string }) {
  const r = await onTimeReport(p, repId);
  if (!r) return (
    <p className="rounded-xl bg-white p-6 text-center text-slate-500 ring-1 ring-slate-200">
      Nothing yet. Once reps tap <b>▶ Start appointment</b> on the appointment card when they get to the house, their start times show here.</p>
  );
  const t = r.total;
  return (
    <div className="space-y-6">
      <Stats>
        <Stat tone="dark" label="On time" value={pc(t.onTime, t.started)} sub={`${t.onTime} of ${t.started} started`} />
        <Stat tone={t.late ? "amber" : undefined} label="Late" value={t.late} sub={t.avgLate != null ? `Average ${t.avgLate} min late` : `More than ${ON_TIME_GRACE_MIN} min after the booked time`} />
        <Stat label="Started in the app" value={pc(t.started, t.appts)} sub={`${t.started} of ${t.appts} appointments`} />
        <Stat tone={t.notStarted ? "amber" : undefined} label="Not started" value={t.notStarted} sub="Rep never tapped Start" />
      </Stats>
      {!repId && (
        <Card title="By rep" note={`On time = started no more than ${ON_TIME_GRACE_MIN} minutes after the booked time.`}>
          <Table head={["Rep", "On time", "Late", "Avg late", "Latest", "Not started", "Appts"]}>
            {r.rows.map((x) => <Row key={x.id} cells={[x.name, `${pc(x.onTime, x.started)} (${x.onTime})`,
              x.late ? <span key="l" className="font-semibold text-amber-700">{x.late}</span> : 0, x.avgLate != null ? `${x.avgLate} min` : "—", x.worst != null ? `${x.worst} min` : "—",
              x.notStarted ? <span key="n" className="font-semibold text-amber-700">{x.notStarted}</span> : 0, x.appts]} />)}
            {!r.rows.length && <Empty cols={7} text="No sales appointments in this period." />}
          </Table>
        </Card>
      )}
      <Card title="Appointments" note="Newest first. Tap a customer to open the appointment.">
        <Table head={["Customer", ...(repId ? [] : ["Rep"]), "Booked", "Started", "Result", ...(repId ? [] : ["Where"])]}>
          {r.list.map((x) => <Row key={x.id} cells={[
            <Link key="c" href={`/customers/${x.customerId}?appt=${x.id}`} className="font-medium text-violet-700 hover:underline">{x.customer}</Link>,
            ...(repId ? [] : [x.rep]), dayTime(x.startAt),
            x.startedAt ? `${time(x.startedAt)}${x.offline ? " *" : ""}` : "—",
            x.startedAt ? <span key="r" className={`rounded px-2 py-0.5 text-xs font-semibold ${lateTone(x.startAt, x.startedAt)}`}>{lateWords(x.startAt, x.startedAt)}</span>
              : <span key="r" className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Not started</span>,
            ...(repId ? [] : [x.lat != null && x.lng != null
              ? <a key="w" href={mapLink(x.lat, x.lng)} target="_blank" rel="noreferrer" className="text-violet-700 underline">{x.miles == null ? "Map" : x.miles < 0.1 ? "At the house" : `${x.miles.toFixed(1)} mi away`}</a>
              : x.startedAt ? "No location" : "—"]),
          ]} />)}
          {!r.list.length && <Empty cols={repId ? 4 : 6} text="No sales appointments in this period." />}
        </Table>
      </Card>
      <Note>
        Sales appointments that already happened in this period (cancelled and no-shows left out), counted from {r.since.toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric", year: "numeric" })}, the first day Start appointment was used.
        Started = when the rep tapped Start appointment; reps can&apos;t change it. * = tapped with no signal and uploaded later, so it&apos;s the phone&apos;s time.
        Where = how far the phone was from the appointment address when they tapped Start.
      </Note>
    </div>
  );
}
