"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moveAppointmentAction } from "@/app/(app)/leads/actions";

/**
 * Drag and drop for the calendar, by event delegation so the grid itself stays server-rendered.
 *   appointments: [data-appt] with data-start (ISO) and data-day (YYYY-MM-DD)
 *   time columns: [data-drop-day] (+ data-drop-rep in the day view), with data-start-hour and data-hour-px
 *   month cells:  [data-drop-month-day]
 *   rep columns:  [data-drop-day] with data-keep-time (Day board): same time, new rep
 * Times snap to 15 minutes. Arizona is always UTC-7.
 */
export function CalendarDnd({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const drag = useRef<{ id: string; start: string; rep?: string; grabMin: number } | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [pending, start] = useTransition();

  const minutesAt = (col: HTMLElement, clientY: number) => {
    const px = Number(col.dataset.hourPx), h0 = Number(col.dataset.startHour);
    const y = clientY - col.getBoundingClientRect().top;
    return h0 * 60 + (y / px) * 60;
  };

  return (
    <div className="relative"
      onDragStart={(e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-appt]");
        if (!el) return;
        const col = el.closest<HTMLElement>("[data-drop-day]");
        const azStart = new Date(el.dataset.start!);
        const startMin = (azStart.getUTCHours() * 60 + azStart.getUTCMinutes() - 7 * 60 + 1440) % 1440;
        drag.current = { id: el.dataset.appt!, start: el.dataset.start!, rep: el.dataset.rep, grabMin: col ? minutesAt(col, e.clientY) - startMin : 0 };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", el.dataset.appt!);
      }}
      onDragOver={(e) => {
        if (!drag.current) return;
        const t = (e.target as HTMLElement).closest("[data-drop-day],[data-drop-month-day]");
        if (t) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }
      }}
      onDragEnd={() => { drag.current = null; }}
      onDrop={(e) => {
        const d = drag.current; drag.current = null;
        if (!d) return;
        const target = (e.target as HTMLElement).closest<HTMLElement>("[data-drop-day],[data-drop-month-day]");
        if (!target) return;
        e.preventDefault();
        let iso: string, rep: string | undefined;
        if (target.dataset.dropMonthDay) {
          // Month: same time of day, new date.
          const old = new Date(d.start);
          const hhmm = new Date(old.getTime() - 7 * 3_600_000).toISOString().slice(11, 16);
          iso = new Date(`${target.dataset.dropMonthDay}T${hhmm}:00-07:00`).toISOString();
        } else if (target.dataset.keepTime !== undefined) {
          iso = new Date(d.start).toISOString();
          rep = target.dataset.dropRep;
        } else {
          let m = Math.round((minutesAt(target, e.clientY) - d.grabMin) / 15) * 15;
          m = Math.max(0, Math.min(23 * 60 + 45, m));
          const hh = String(Math.floor(m / 60)).padStart(2, "0"), mm = String(m % 60).padStart(2, "0");
          iso = new Date(`${target.dataset.dropDay}T${hh}:${mm}:00-07:00`).toISOString();
          rep = target.dataset.dropRep;
        }
        if (iso === new Date(d.start).toISOString() && (rep === undefined || rep === d.rep)) return;
        start(async () => {
          const res = await moveAppointmentAction(d.id, iso, rep);
          if ("error" in res && res.error) setMsg({ text: res.error, bad: true });
          else {
            const when = new Date(iso).toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
            setMsg({ text: rep !== undefined && iso === new Date(d.start).toISOString() ? "Rep changed" : `Moved to ${when}`, bad: false });
            router.refresh();
          }
          setTimeout(() => setMsg(null), 4000);
        });
      }}>
      {children}
      {(pending || msg) && (
        <div className={`fixed bottom-4 right-4 z-50 rounded-lg px-4 py-2 text-sm shadow-lg ${pending ? "bg-slate-800 text-white" : msg?.bad ? "bg-red-600 text-white" : "bg-green-600 text-white"}`}>
          {pending ? "Moving…" : msg?.text}
        </div>
      )}
    </div>
  );
}
