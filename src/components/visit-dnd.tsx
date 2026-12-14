"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moveVisitAction, moveVisitCrewAction } from "@/app/(app)/production/calendar/actions";

/**
 * Drag and drop for the production calendar (event delegation over server-rendered markup):
 *   visits: [data-visit] with data-from-day (the day cell the card is shown in)
 *   targets: [data-drop-day]
 * Dropping moves the whole visit by the same number of days; its times and length stay the same.
 * Day view also has crew columns (data-from-crew / data-drop-crew): dropping in another crew's column hands the visit to that crew.
 */
export function VisitDnd({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const drag = useRef<{ id: string; from: string; first: string; crew?: string } | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shiftDay = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const diff = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);

  return (
    <div className="relative"
      onDragStart={(e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>("[data-visit]");
        if (!el) return;
        drag.current = { id: el.dataset.visit!, from: el.dataset.fromDay!, first: el.dataset.firstDay!, crew: el.dataset.fromCrew };
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", el.dataset.visit!);
      }}
      onDragOver={(e) => {
        if (!drag.current) return;
        const t = (e.target as HTMLElement).closest<HTMLElement>("[data-drop-day]");
        if (t) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; const k = t.dataset.dropCrew ? `${t.dataset.dropDay}|${t.dataset.dropCrew}` : t.dataset.dropDay!; if (over !== k) setOver(k); }
      }}
      onDragEnd={() => { drag.current = null; setOver(null); }}
      onDrop={(e) => {
        const d = drag.current; drag.current = null; setOver(null);
        const t = (e.target as HTMLElement).closest<HTMLElement>("[data-drop-day]");
        if (!d || !t) return;
        e.preventDefault();
        const toCrew = t.dataset.dropCrew;
        if (toCrew && d.crew && toCrew !== d.crew && t.dataset.dropDay === d.from) {
          const name = t.closest<HTMLElement>("[data-crew-name]")?.dataset.crewName ?? "that crew";
          start(async () => {
            const res = await moveVisitCrewAction(d.id, d.crew!, toCrew);
            if (res.error) setMsg({ text: res.error, bad: true });
            else { setMsg({ text: toCrew === "none" ? "Crew taken off" : `Given to ${name}`, bad: false }); router.refresh(); }
            setTimeout(() => setMsg(null), 4000);
          });
          return;
        }
        // Dropping day 2 of a 3-day visit on Friday makes Friday its day 2.
        const toFirst = shiftDay(d.first, diff(t.dataset.dropDay!, d.from));
        if (toFirst === d.first) return;
        start(async () => {
          const res = await moveVisitAction(d.id, toFirst);
          if (res.error) setMsg({ text: res.error, bad: true });
          else {
            setMsg({ text: `Moved to ${new Date(`${toFirst}T12:00:00-07:00`).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" })}`, bad: false });
            router.refresh();
          }
          setTimeout(() => setMsg(null), 4000);
        });
      }}>
      <style>{over ? (over.includes("|") ? `[data-drop-day="${over.split("|")[0]}"][data-drop-crew="${over.split("|")[1]}"]` : `[data-drop-day="${over}"]`) + "{background:rgb(237 233 254 / .7)}" : ""}</style>
      {children}
      {(pending || msg) && (
        <div className={`fixed bottom-4 right-4 z-50 rounded-lg px-4 py-2 text-sm shadow-lg ${pending ? "bg-slate-800 text-white" : msg?.bad ? "bg-red-600 text-white" : "bg-green-600 text-white"}`}>
          {pending ? "Saving…" : msg?.text}
        </div>
      )}
    </div>
  );
}
