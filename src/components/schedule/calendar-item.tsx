import Link from "next/link";
import { taskDoneAction } from "@/app/(app)/schedule/actions";

/** A task, event or time off drawn on the Calendar. Tapping it opens its details. */
export type CalItem = {
  key: string;
  kind: "task" | "event" | "timeoff" | "install";
  id: string;
  title: string;
  /** "All day", "1:00 PM – 2:00 PM", "Due 3:00 PM" */
  when: string;
  allDay: boolean;
  /** Minutes after Arizona midnight on that day (0 for all-day), and how long, for the week grid. */
  startMin: number;
  mins: number;
  /** People it belongs to (their calendar columns). "all" = the whole team. */
  people: string[] | "all";
  sub?: string;
  /** Overrides the "Task" label, e.g. "Follow-up call". */
  label?: string;
  done?: boolean;
  overdue?: boolean;
  /** Where tapping it goes, when not its own details page (installs open the customer). */
  href?: string;
};

export const itemHref = (i: CalItem) => i.href ?? `/schedule/item/${i.kind}/${i.id}`;

const BAR = { task: "bg-amber-500", event: "bg-sky-600", timeoff: "bg-slate-400", install: "bg-emerald-600" } as const;
const LABEL = { task: "Task", event: "Event", timeoff: "Time off", install: "Install" } as const;
/** Time off is drawn striped so it reads as "blocked". */
const OFF_BG = { backgroundImage: "repeating-linear-gradient(135deg, rgba(148,163,184,.18) 0 6px, transparent 6px 12px)" };

function TaskTick({ i, small = false }: { i: CalItem; small?: boolean }) {
  return (
    <form action={taskDoneAction} className="shrink-0">
      <input type="hidden" name="id" value={i.id} /><input type="hidden" name="done" value={i.done ? "0" : "1"} />
      <button aria-label={i.done ? "Mark not done" : "Mark done"}
        className={`flex items-center justify-center rounded border-2 ${small ? "h-3.5 w-3.5 text-[9px]" : "h-6 w-6 text-sm"} ${i.done ? "border-green-600 bg-green-600 text-white" : i.overdue ? "border-red-500 bg-white" : "border-amber-500 bg-white"}`}>{i.done ? "✓" : ""}</button>
    </form>
  );
}

/** Day and List views: a card the same size as an appointment card. */
export function ItemCard({ i }: { i: CalItem }) {
  return (
    <div className={`flex items-stretch rounded-xl border shadow-sm ${i.kind === "timeoff" ? "border-slate-300 bg-slate-50" : i.overdue ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`} style={i.kind === "timeoff" ? OFF_BG : undefined}>
      <Link prefetch={false} href={itemHref(i)} className="flex min-w-0 flex-1 gap-3 p-3">
        <span className={`w-1.5 shrink-0 self-stretch rounded-full ${BAR[i.kind]}`} />
        <span className={`min-w-0 flex-1 space-y-1 ${i.done ? "opacity-60" : ""}`}>
          <span className={`block font-bold leading-snug text-slate-900 ${i.done && i.kind === "task" ? "line-through" : ""}`}>{i.title}</span>
          <span className="block text-sm leading-snug text-slate-600">{i.label ?? LABEL[i.kind]}{i.overdue ? " · Overdue" : ""}{i.kind === "install" && i.done ? " · Done" : ""}</span>
          <span className="block text-sm leading-snug text-slate-700">{i.when}</span>
          {i.sub && <span className="block text-sm leading-snug text-slate-600 line-clamp-2">{i.sub}</span>}
        </span>
      </Link>
      {i.kind === "task" && <div className="p-3 pl-0"><TaskTick i={i} /></div>}
    </div>
  );
}

/** Week (all-day row) and Month views: one line. */
export function ItemChip({ i }: { i: CalItem }) {
  const tone = i.kind === "timeoff" ? "border-slate-300 bg-slate-100 text-slate-700" : i.kind === "event" ? "border-sky-300 bg-sky-50 text-sky-950"
    : i.kind === "install" ? "border-emerald-300 bg-emerald-50 text-emerald-950" : i.done ? "border-slate-200 bg-slate-50 text-slate-400" : i.overdue ? "border-red-300 bg-red-50 text-red-900" : "border-amber-300 bg-amber-50 text-amber-950";
  return (
    <div className={`flex items-center gap-1 rounded border px-1 py-0.5 text-[11px] leading-tight ${tone}`} style={i.kind === "timeoff" ? OFF_BG : undefined}>
      {i.kind === "task" && <TaskTick i={i} small />}
      <Link prefetch={false} href={itemHref(i)} title={[i.label ?? LABEL[i.kind], i.title, i.when, i.sub].filter(Boolean).join("\n")} className={`min-w-0 flex-1 truncate font-medium hover:underline ${i.done ? "line-through" : ""}`}>
        {i.kind === "timeoff" ? "🌴 " : i.kind === "event" ? "★ " : i.kind === "install" ? "🛠 " : ""}{!i.allDay && i.kind !== "timeoff" ? `${i.when.replace(/^Due /, "").split(" – ")[0]} ` : ""}{i.title}</Link>
    </div>
  );
}

/** Week view time grid: a block like an appointment, in the item's colour. */
export function ItemBlock({ i, style }: { i: CalItem; style: React.CSSProperties }) {
  const tone = i.kind === "timeoff" ? "border border-slate-300 bg-slate-100 text-slate-700" : i.kind === "event" ? "bg-sky-600 text-white" : i.kind === "install" ? "bg-emerald-600 text-white" : "border border-amber-300 bg-amber-100 text-amber-950";
  return (
    <Link prefetch={false} href={itemHref(i)} title={[i.label ?? LABEL[i.kind], i.title, i.when, i.sub].filter(Boolean).join("\n")}
      className={`absolute overflow-hidden rounded-md px-1.5 py-1 text-[11px] leading-tight shadow-sm hover:z-20 hover:shadow-md ${tone} ${i.done ? "opacity-60 line-through" : ""}`} style={{ ...style, ...(i.kind === "timeoff" ? OFF_BG : {}) }}>
      <p className="truncate font-semibold">{i.title}</p>
      <p className="truncate opacity-90">{i.label ?? LABEL[i.kind]}{i.sub ? ` · ${i.sub}` : ""}</p>
    </Link>
  );
}
