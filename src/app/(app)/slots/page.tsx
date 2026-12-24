import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { chatAccess, visibleWhere } from "@/lib/chat";
import { EventsTabs } from "@/components/events/events-tabs";
import { CopyLink } from "@/components/copy-link";
import { AutoRefresh } from "@/components/slots/auto-refresh";
import { addDay, azAt, todayAz, TZ } from "@/lib/events";
import { DayTimesFields } from "@/components/slots/day-times-fields";
import { canManageSlots, canSeeSlots, capacityFor, dayName, MAX_DATE_AHEAD, MAIN_AREA, outOfTownAreas, pickArea, slotBoard, slotConfig, slotsText, timeLabel } from "@/lib/open-slots";
import { saveDayAction, postSlotsAction } from "./actions";

const short = (date: string) => azAt(date, "12:00").toLocaleDateString("en-US", { timeZone: TZ, month: "short", day: "numeric" });

/**
 * Open slots: how many sales appointments each start time still needs, live. Replaces the manager's Slack post.
 * Brand ambassadors and setters tap a time to book a lead into it; managers set the numbers.
 */
export default async function SlotsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; area?: string; day?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { perms, user } = session;
  if (!canSeeSlots(perms, user.role.ownRecordsOnly)) redirect("/?denied=events");
  const sp = await searchParams;
  const manage = canManageSlots(session);
  // Out-of-town areas (Tucson) have their own board, own times and own bookings (David, 2026-12-11).
  const areas = await outOfTownAreas();
  const area = pickArea(areas, sp.area);
  const far = !!area.key;
  const cfg = await slotConfig(area.key);
  const days = await slotBoard(cfg, undefined, area.key);
  const withArea = (path: string) => (far ? `${path}${path.includes("?") ? "&" : "?"}area=${area.key}` : path);
  const today = todayAz();
  // "Set any date" (Ron, 2026-12-11): managers set one date's own times however far out, not only the days the board shows.
  const lastDay = addDay(today, MAX_DATE_AHEAD);
  const pickDay = manage && sp.day && /^\d{4}-\d{2}-\d{2}$/.test(sp.day) && sp.day >= today && sp.day <= lastDay ? sp.day : null;
  const boardEnd = days[days.length - 1].date;
  const setAhead = Object.keys(cfg.dates).filter((d) => d > boardEnd).sort();
  const total = days.reduce((n, d) => n + d.open, 0);
  const booked = days.reduce((n, d) => n + d.booked, 0);
  const onTeam = can(perms, "events") ? !!(await db.eventStaff.findUnique({ where: { userId: user.id }, select: { active: true } }))?.active : false;
  const channels = manage ? await db.chatChannel.findMany({ where: { kind: "channel", AND: [visibleWhere(user.id, await chatAccess(session))] },
    orderBy: { name: "asc" }, select: { id: true, name: true } }) : [];
  const slotChannel = channels.find((c) => c.name === "open-slots");
  // Setters and managers book from Book New Lead; brand ambassadors from the event sign-up form (they get the credit).
  const viaLeads = can(perms, "leads", "view");
  const canBook = can(perms, "leads", "create") && can(perms, "scheduling", "create");
  const bookQ = (extra: Record<string, string>) => new URLSearchParams({ ...extra, ...(far ? { slotArea: area.key } : {}) });
  const bookHref = (date: string, time: string) => viaLeads
    ? `/leads?${bookQ({ add: "1", apptDate: date, apptTime: time })}#add-lead`
    : `/leads/event?${bookQ({ apptDate: date, apptTime: time })}`;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <AutoRefresh />
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">{far ? `${area.name} slots` : "Open slots"}</h1>
        {manage && <Link href={withArea("/slots/edit")} className="text-sm font-medium text-violet-700 hover:underline">Edit times &amp; numbers ›</Link>}
      </div>
      {can(perms, "events") && <EventsTabs perms={perms} on="slots" onTeam={onTeam} />}
      {areas.length > 0 && (
        <nav aria-label="Booking area" className="flex gap-2 overflow-x-auto [scrollbar-width:none]" data-testid="slot-areas">
          {[MAIN_AREA, ...areas].map((a) => {
            const on = a.key === area.key;
            return (
              <Link key={a.key || "main"} href={a.key ? `/slots?area=${a.key}` : "/slots"} aria-current={on ? "page" : undefined}
                className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${on ? (a.key ? "border-orange-600 bg-orange-600 text-white" : "border-violet-700 bg-violet-700 text-white")
                  : "border-slate-300 bg-white text-slate-700"}`}>{a.key ? `🚗 ${a.name}` : a.name}</Link>
            );
          })}
        </nav>
      )}
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className={`rounded-2xl p-5 text-white ${far ? "bg-orange-600" : "bg-violet-700"}`}>
        <p className="text-sm font-medium text-white/80">{far ? `${area.name} appointments we still need` : "Appointments we still need"}</p>
        <p className="mt-1 text-4xl font-bold tabular-nums">{total}</p>
        <p className="mt-1 text-sm text-white/80">{short(days[0].date)} – {short(days[days.length - 1].date)} · {booked} booked so far · updates live</p>
        <div className={`mt-4 gap-1.5 ${days.length <= 7 ? "grid grid-flow-col auto-cols-fr" : "flex overflow-x-auto [scrollbar-width:none]"}`}>
          {days.map((d) => (
            <a key={d.date} href={`#d-${d.date}`} className={`flex min-w-11 flex-1 flex-col items-center rounded-lg px-0.5 py-1.5 ${d.open ? "bg-white/15" : "bg-white/5 text-white/50"}`}>
              <span className="text-[11px] uppercase tracking-wide">{d.date === today ? "Today" : azAt(d.date, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" })}</span>
              <span className="text-lg font-bold tabular-nums">{d.capacity ? d.open : "–"}</span>
            </a>
          ))}
        </div>
      </section>

      {far && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900">
          <p>Out-of-town board. Only appointments with an address in {area.regions.join(", ")} count here, and they don&apos;t take any Phoenix-area slots.</p>
          {canBook && <Link href={viaLeads ? `/leads?${bookQ({ add: "1" })}#add-lead` : `/leads/event?${bookQ({})}`}
            className="shrink-0 rounded-lg bg-orange-600 px-3 py-2 font-semibold text-white active:bg-orange-700">+ Book {area.name} lead</Link>}
        </div>
      )}
      {!cfg.saved && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {far ? `These are starting numbers for ${area.name}: one appointment at each usual time, Monday to Saturday.` : "These are starting numbers: every time takes one appointment per sales rep, Monday to Saturday."}{" "}
          {manage ? <Link href={withArea("/slots/edit")} className="font-semibold underline">Set the real numbers</Link> : "A manager will set the real numbers."}
        </p>
      )}
      {manage && (
        <section id="any-date" className={`scroll-mt-20 space-y-3 rounded-2xl border bg-white p-4 ${far ? "border-orange-200" : "border-slate-200"}`} data-testid="any-date">
          <div>
            <h2 className="font-semibold text-slate-900">📅 Set any date{far ? ` for ${area.name}` : ""}</h2>
            <p className="text-sm text-slate-500">Open a day further out than the board shows (up to a year) and set its own times and numbers.{far ? ` Handy for planning ${area.name} trips.` : ""}</p>
          </div>
          <form action="/slots#any-date" className="flex flex-wrap items-end gap-2">
            {far && <input type="hidden" name="area" value={area.key} />}
            <label className="text-xs text-slate-600">Date
              <input type="date" name="day" required min={today} max={lastDay} defaultValue={pickDay ?? ""}
                className="mt-0.5 block rounded-md border border-slate-300 bg-white px-2 py-2 text-base" /></label>
            <button className={`rounded-md px-4 py-2 text-sm font-semibold text-white ${far ? "bg-orange-600 active:bg-orange-700" : "bg-violet-700 active:bg-violet-800"}`}>Open day</button>
          </form>
          {setAhead.length > 0 && (
            <div className="text-sm">
              <p className="text-xs text-slate-500">Already set past the board:</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {setAhead.map((d) => (
                  <Link key={d} prefetch={false} href={withArea(`/slots?day=${d}`) + "#any-date"} className={`rounded-full border px-3 py-1 ${d === pickDay ? "border-violet-700 bg-violet-700 text-white" : "border-slate-300 text-slate-700"}`}>
                    {short(d)}{Object.keys(cfg.dates[d]).length ? ` · ${Object.values(cfg.dates[d]).reduce((a, b) => a + b, 0)}` : " · closed"}</Link>
                ))}
              </div>
            </div>
          )}
          {pickDay && (
            <form key={pickDay} action={saveDayAction} className="space-y-2 rounded-xl bg-slate-50 p-3">
              <input type="hidden" name="date" value={pickDay} />
              <input type="hidden" name="area" value={area.key} />
              <input type="hidden" name="pick" value="1" />
              <p className="font-semibold text-slate-900">{azAt(pickDay, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                {cfg.dates[pickDay] ? <span className="ml-2 inline-block whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Set for this day</span>
                  : <span className="ml-2 text-xs font-normal text-slate-500">(usual {azAt(pickDay, "12:00").toLocaleDateString("en-US", { timeZone: TZ, weekday: "long" })} times)</span>}</p>
              <div className="max-w-sm"><DayTimesFields prefix="" day={capacityFor(cfg, pickDay)} /></div>
              <p className="text-xs text-slate-500">Start times and how many appointments each takes. No times = closed that day.
                {pickDay > boardEnd ? " Setters can book it once it's inside the board's range, or set the board further out in Edit times & numbers." : ""}</p>
              <div className="flex gap-2">
                <button className={`rounded-md px-3 py-2 text-sm font-medium text-white ${far ? "bg-orange-600" : "bg-violet-700"}`}>Save this day</button>
                {cfg.dates[pickDay] && <button name="reset" value="1" className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700">Back to usual</button>}
              </div>
            </form>
          )}
        </section>
      )}
      {canBook && total > 0 && <p className="px-1 text-sm text-slate-500">Tap a time to book a lead into it.</p>}

      {days.map((d) => {
        const closed = d.capacity === 0;
        return (
          <section key={d.date} id={`d-${d.date}`} className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-semibold text-slate-900">{dayName(d.date, today)} <span className="font-normal text-slate-500">{short(d.date)}</span>
                {d.changed && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">Changed for this day</span>}
                {d.off.length > 0 && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Off: {d.off.join(", ")}</span>}</h2>
              <span className={`shrink-0 text-sm font-semibold ${closed ? "text-slate-400" : d.open ? "text-green-700" : "text-slate-500"}`}>
                {closed ? "Closed" : d.open ? `Need ${d.open}` : "All full 🎉"}</span>
            </div>
            {!closed && (
              <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {d.slots.filter((s) => s.capacity > 0 || s.booked > 0).map((s) => {
                  const body = (
                    <>
                      <span className="block text-base font-semibold">{timeLabel(s.time)}</span>
                      <span className={`block text-sm font-medium ${s.open ? "text-green-700" : "text-slate-400"}`}>{s.past ? "Past" : s.open ? `${s.open} open` : "Full"}</span>
                      <span className="block text-xs text-slate-400">{s.booked} of {s.capacity} booked</span>
                    </>
                  );
                  const cls = "block rounded-xl border px-2 py-2.5 text-center";
                  return (
                    <li key={s.time}>
                      {s.open && canBook
                        ? <Link prefetch={false} href={bookHref(d.date, s.time)} className={`${cls} border-green-300 bg-green-50 text-slate-900 active:bg-green-100`}>{body}</Link>
                        : <div className={`${cls} ${s.open ? "border-green-300 bg-green-50 text-slate-900" : "border-slate-200 bg-slate-50 text-slate-500"}`}>{body}</div>}
                    </li>
                  );
                })}
              </ul>
            )}
            {manage && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-violet-700">Change this day only</summary>
                <form action={saveDayAction} className="mt-2 space-y-2">
                  <input type="hidden" name="date" value={d.date} />
                  <input type="hidden" name="area" value={area.key} />
                  <div className="max-w-sm"><DayTimesFields prefix="" day={capacityFor(cfg, d.date)} /></div>
                  <p className="text-xs text-slate-500">This day&apos;s own start times and how many appointments each takes (e.g. a rep is off, different hours). No times = closed that day.</p>
                  <div className="flex gap-2">
                    <button className="rounded-md bg-violet-700 px-3 py-1.5 font-medium text-white">Save this day</button>
                    {d.changed && <button name="reset" value="1" className="rounded-md border border-slate-300 px-3 py-1.5 text-slate-700">Back to usual</button>}
                  </div>
                </form>
              </details>
            )}
          </section>
        );
      })}

      {manage && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="font-semibold text-slate-900">Tell the team</h2>
          <p className="text-sm text-slate-500">Everyone above can open this page any time, so there&apos;s no need to post updates. If you want a nudge, post it in Messages and everyone in the channel gets a notification.</p>
          <form action={postSlotsAction} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="area" value={area.key} />
            <select name="channelId" defaultValue={slotChannel?.id ?? "new"} className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm sm:w-auto sm:flex-1">
              {!slotChannel && <option value="new">#open-slots (new channel)</option>}
              {channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}
            </select>
            <button className="rounded-md bg-violet-700 px-3 py-2 text-sm font-medium text-white">Post to Messages</button>
            <CopyLink text={slotsText(days, undefined, far ? area.name : undefined)} label="Copy as text" className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700" />
          </form>
          <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-sans text-sm text-slate-700">{slotsText(days, undefined, far ? area.name : undefined)}</pre>
        </section>
      )}
    </div>
  );
}
