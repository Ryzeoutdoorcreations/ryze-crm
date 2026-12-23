"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { loadHomeBoard, saveMonthlyGoal } from "@/lib/home-board-actions";
import { BOARD_PERIODS, type BoardPeriod, type Note } from "@/lib/home-board-core";
import type { Board } from "@/lib/home-board";

const TONE = { good: "text-green-700", bad: "text-red-700", plain: "text-slate-500" };
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** Opens the full report when this person can see it. */
function Box({ href, className, children }: { href: string | null; className: string; children: React.ReactNode }) {
  return href ? <Link href={href} className={`block ${className} hover:border-violet-300`}>{children}</Link> : <div className={className}>{children}</div>;
}
const Small = ({ note }: { note: Note }) => (note ? <p className={`mt-0.5 text-xs ${TONE[note.tone]}`}>{note.text}</p> : null);

/** The scoreboard at the top of the home page (David 2026-12-22). `first` is this month, drawn with the page; Day and Year load when tapped. */
export function HomeScoreboard({ first }: { first: Board }) {
  const [picked, setPicked] = useState<BoardPeriod>(first.period);
  const [loaded, setLoaded] = useState<Partial<Record<BoardPeriod, Board>>>({});
  const [failed, setFailed] = useState(false);
  const asked = useRef<BoardPeriod>(first.period);
  // This month always comes from the page, so it's fresh after every save.
  const [last, setLast] = useState<Board | null>(null);
  const board = picked === first.period ? first : loaded[picked] ?? last ?? first;
  const waiting = board.period !== picked && !failed;

  async function pick(p: BoardPeriod) {
    setLast(board);
    setPicked(p);
    setFailed(false);
    asked.current = p;
    if (p === first.period) return;
    const b = await loadHomeBoard(p).catch(() => null);
    if (b) setLoaded((x) => ({ ...x, [p]: b }));
    else if (asked.current === p) setFailed(true);
  }
  const words = BOARD_PERIODS[board.period].words;

  return (
    <section aria-label="Scoreboard" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Scoreboard</h2>
        <div role="group" aria-label="Period" className="flex rounded-xl bg-slate-100 p-1">
          {(Object.keys(BOARD_PERIODS) as BoardPeriod[]).map((p) => (
            <button key={p} type="button" aria-pressed={picked === p} onClick={() => void pick(p)}
              className={`min-h-10 rounded-lg px-3 text-sm font-semibold ${picked === p ? "bg-violet-700 text-white" : "text-slate-700"}`}>{BOARD_PERIODS[p].tab}</button>))}
        </div>
      </div>
      {failed && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900">Those numbers didn&rsquo;t load. Check your signal and tap {BOARD_PERIODS[picked].tab} again.</p>}

      <div aria-busy={waiting} className={`space-y-3 transition-opacity ${waiting ? "opacity-50" : ""}`}>
        <div className="rounded-2xl bg-[linear-gradient(125deg,#1b1140,#4c1d95_60%,#a21c6b)] p-5 text-white">
          <Box href={board.main.href} className="">
            <p className="text-sm text-white/80">{board.main.label} {words}</p>
            <p className="text-4xl font-bold tracking-tight tabular-nums">{board.main.value}</p>
            {board.main.note && <p className="mt-0.5 text-sm text-white/80">{board.main.note.text}</p>}
          </Box>
          {board.company !== null && (
            <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-white/25 pt-3">
              <span className="text-sm text-white/90">Company revenue {words}</span><span className="text-xl font-bold tabular-nums">{board.company}</span></p>)}
          {board.period === "month" && <Goal key={board.goal?.amount ?? 0} goal={board.goal} canSet={board.canSetGoal} />}
        </div>
        <div className={`grid grid-cols-2 gap-3 ${board.tiles.length > 2 ? "md:grid-cols-4" : ""}`}>
          {board.tiles.map((t) => (
            <Box key={t.label} href={t.href} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-sm text-slate-500">{t.label}</p>
              <p className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">{t.value}</p>
              <Small note={t.note} />
            </Box>))}
        </div>
      </div>
    </section>
  );
}

/** Progress to the monthly goal. The Owner, Super Admins and Admins tap it to type or change the amount. */
function Goal({ goal, canSet }: { goal: Board["goal"]; canSet: boolean }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!goal && !canSet) return null;

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = String(new FormData(e.currentTarget).get("goal") ?? "").replace(/[$,\s]/g, "");
    const amount = typed === "" ? 0 : Number(typed);
    if (!Number.isFinite(amount) || amount < 0) { setError("Type a dollar amount, like 500000."); return; }
    setBusy(true); setError("");
    const ok = await saveMonthlyGoal(amount).catch(() => false);
    setBusy(false);
    if (ok) setEditing(false); else setError("The goal didn't save. Check your signal and try again.");
  }

  return (
    <div className="mt-3">
      {goal && (
        <div role="progressbar" aria-label="Monthly sales goal" aria-valuenow={Math.min(goal.percent, 100)} aria-valuemin={0} aria-valuemax={100} className="h-2.5 overflow-hidden rounded-full bg-white/20">
          <div className="h-full rounded-full bg-[#fff]" style={{ width: `${Math.max(0, Math.min(goal.percent, 100))}%` }} /></div>)}
      {editing ? (
        <form onSubmit={save} className="mt-2 space-y-2">
          <label className="block text-sm text-white/90">Monthly sales goal
            <span className="mt-1 flex gap-2">
              <input name="goal" inputMode="numeric" autoFocus defaultValue={goal ? goal.amount.toLocaleString("en-US") : ""} placeholder="Leave empty for no goal"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/30 bg-black/30 px-3 text-base text-white placeholder:text-white/50" />
              <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-white/20 px-4 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
              <button type="button" onClick={() => { setEditing(false); setError(""); }} className="min-h-11 px-2 text-sm text-white/80">Cancel</button></span></label>
          {error && <p role="alert" className="text-sm font-medium text-white">{error}</p>}
        </form>
      ) : (
        <p className="mt-1 flex items-center justify-between gap-3 text-sm text-white/90">
          <span>{goal ? `${goal.percent}% of the ${usd(goal.amount)} goal` : ""}</span>
          {canSet && <button type="button" onClick={() => setEditing(true)} className="-my-1 min-h-11 font-semibold text-white underline underline-offset-2">{goal ? "Edit goal" : "Set a monthly goal"}</button>}</p>)}
    </div>
  );
}
