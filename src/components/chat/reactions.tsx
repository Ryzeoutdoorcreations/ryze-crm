"use client";
/**
 * Slack-style emoji reactions and the hard-press message menu (David 2026-12-07).
 * - Chips under a message: emoji + count. Tap to add/take off yours; hold a chip to see who reacted.
 * - Hard-press (or right-click / ⋯) a message: quick emojis, Reply, Copy text, and the old Report/Block/Delete options.
 */
import { useEffect, useRef, useState } from "react";
import type { ChatReactionGroup } from "@/lib/chat";
import { Avatar } from "./util";

/** The team's go-to reactions (from #show-me-the-money in Slack, David 2026-12-09). Always on the hard-press row. */
export const QUICK = ["💥", "💣", "🔥", "😎", "✅", "👀", "🤘"];
const RECENT_KEY = "ryze.chat.recentEmoji";
/** The emojis this person used last on this device (newest first). */
export function recentEmojis(n = 16): string[] {
  let saved: string[] = [];
  try { saved = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); } catch { /* private mode */ }
  return (Array.isArray(saved) ? saved.filter((x) => typeof x === "string") : []).slice(0, n);
}
export function rememberEmoji(e: string) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recentEmojis(16).filter((x) => x !== e)].slice(0, 16))); } catch { /* private mode */ }
}

const GROUPS: { name: string; list: string[] }[] = [
  { name: "Smileys", list: ["😀", "😃", "😄", "😁", "😆", "😅", "🤣", "😂", "🙂", "😉", "😊", "😇", "🥰", "😍", "🤩", "😘", "😋", "😛", "😜", "🤪", "🤑", "🤗", "🤭", "🤫", "🤔", "🤐", "😐", "😑", "😶", "😏", "😒", "🙄", "😬", "😮‍💨", "😌", "😔", "😪", "😴", "😷", "🤒", "🤕", "🤢", "🥵", "🥶", "😵", "🤯", "🤠", "🥳", "😎", "🤓", "🧐", "😕", "😟", "🙁", "😮", "😲", "😳", "🥺", "😢", "😭", "😱", "😤", "😡", "🤬", "💀", "💩", "🤡", "👻"] },
  { name: "Hands", list: ["👍", "👎", "👊", "✊", "🤛", "🤜", "👏", "🙌", "👐", "🤝", "🙏", "✌️", "🤞", "🤟", "🤘", "👌", "🤌", "👈", "👉", "👆", "👇", "☝️", "✋", "🖐️", "🖖", "👋", "🤙", "💪", "🫡", "🫶", "✍️", "👀"] },
  { name: "Hearts & symbols", list: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "💔", "❤️‍🔥", "💯", "💥", "💣", "💫", "⭐", "🌟", "✨", "⚡", "🔥", "💦", "✅", "☑️", "✔️", "❌", "❗", "❓", "‼️", "⚠️", "🚫", "🆗", "🆒", "🆕", "🔝", "💤", "💬", "👑", "🏆", "🥇", "🎯"] },
  { name: "Work & fun", list: ["🎉", "🎊", "🥂", "🍾", "🍻", "☕", "🍕", "🌮", "🍔", "🎂", "💰", "💵", "💸", "🤑", "📈", "📉", "📅", "⏰", "⏳", "📞", "📸", "📍", "🏠", "🏡", "🌳", "🌴", "🌵", "🌱", "🌞", "🌧️", "🔨", "🛠️", "🧱", "🚚", "🚗", "🚀", "🏁", "🧠"] },
];

/**
 * iPhone keeps the same hard-press going after our menu opens, so it starts selecting text
 * in whatever is under the finger (the menu's preview, or the whole screen). Block text
 * selection everywhere until that finger lifts (David 2026-12-16).
 */
function blockSelectionUntilLift() {
  if (typeof document === "undefined") return;
  const stop = (e: Event) => e.preventDefault();
  const root = document.documentElement;
  root.classList.add("no-select");
  document.addEventListener("selectstart", stop, true);
  const done = () => {
    document.removeEventListener("selectstart", stop, true);
    window.removeEventListener("pointerup", done, true);
    window.removeEventListener("pointercancel", done, true);
    window.removeEventListener("touchend", done, true);
    window.removeEventListener("touchcancel", done, true);
    // Let iOS finish the gesture before text can be selected again.
    setTimeout(() => { root.classList.remove("no-select"); window.getSelection()?.removeAllRanges(); }, 50);
  };
  window.addEventListener("pointerup", done, true);
  window.addEventListener("pointercancel", done, true);
  window.addEventListener("touchend", done, true);
  window.addEventListener("touchcancel", done, true);
}

/** Hold for about half a second (finger or mouse). Moving the finger (scrolling) cancels it. */
export function useLongPress(onLong: () => void, ms = 450) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const clear = () => { if (t.current) clearTimeout(t.current); t.current = null; start.current = null; };
  useEffect(() => clear, []);
  return {
    fired,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        fired.current = false;
        start.current = { x: e.clientX, y: e.clientY };
        if (e.pointerType !== "mouse") blockSelectionUntilLift();
        t.current = setTimeout(() => { fired.current = true; clear(); window.getSelection()?.removeAllRanges(); navigator.vibrate?.(10); onLong(); }, ms);
      },
      onPointerMove: (e: React.PointerEvent) => { const s = start.current; if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) clear(); },
      onPointerUp: clear, onPointerCancel: clear, onPointerLeave: clear,
      onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); if (!fired.current) { clear(); onLong(); } },
      /** A tap right after a hard-press shouldn't also open a photo or link. */
      onClickCapture: (e: React.MouseEvent) => { if (fired.current) { e.preventDefault(); e.stopPropagation(); fired.current = false; } },
    },
  };
}

const names = (g: ChatReactionGroup, meId: string) => {
  const list = g.users.map((u) => (u.id === meId ? "You" : u.name.split(" ")[0]));
  return list.length <= 3 ? list.join(", ").replace(/, ([^,]*)$/, " and $1") : `${list.slice(0, 3).join(", ")} and ${list.length - 3} more`;
};

/** The chips row under a message, plus the add-reaction button (like Slack's ☺+). */
export function ReactionChips({ reactions, meId, align, onToggle, onAdd, onWho }: {
  reactions: ChatReactionGroup[]; meId: string; align: "start" | "end"; onToggle: (emoji: string) => void; onAdd: () => void; onWho: (emoji: string) => void;
}) {
  if (!reactions.length) return null;
  return (
    <div className={`mt-1 flex flex-wrap gap-1 ${align === "end" ? "justify-end" : ""}`}>
      {reactions.map((g) => <Chip key={g.emoji} g={g} meId={meId} onToggle={onToggle} onWho={onWho} />)}
      <button type="button" onClick={onAdd} aria-label="Add reaction" title="Add reaction"
        className="flex h-8 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700">
        <AddReactionIcon className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

function Chip({ g, meId, onToggle, onWho }: { g: ChatReactionGroup; meId: string; onToggle: (emoji: string) => void; onWho: (emoji: string) => void }) {
  const mine = g.users.some((u) => u.id === meId);
  const press = useLongPress(() => onWho(g.emoji));
  return (
    <button type="button" {...press.handlers} onClick={() => onToggle(g.emoji)} aria-pressed={mine} title={`${names(g, meId)} reacted with ${g.emoji}`}
      aria-label={`${g.emoji} ${g.users.length}. ${names(g, meId)}. Tap to ${mine ? "take off your reaction" : "react"}, hold to see who.`}
      className={`flex h-8 select-none items-center gap-1 rounded-full border px-2.5 text-sm [-webkit-touch-callout:none] ${mine ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>
      <span className="text-base leading-none">{g.emoji}</span>
      <span className="font-semibold tabular-nums">{g.users.length}</span>
    </button>
  );
}

export function AddReactionIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M20.5 11.5a8.5 8.5 0 1 1-8-8.49" />
      <path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2" />
      <circle cx="9" cy="9.5" r=".6" fill="currentColor" /><circle cx="15" cy="9.5" r=".6" fill="currentColor" />
      <path d="M19 2v5M16.5 4.5h5" />
    </svg>
  );
}

/** A bottom sheet on phones, a centered card on bigger screens (same look as the app's .confirm-pop). */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <>
      <div className="fixed inset-0 z-[60] bg-slate-900/55" onClick={onClose} aria-hidden="true" />
      <div role="dialog" aria-modal="true" aria-label={label} className="confirm-pop-panel select-none rounded-2xl [-webkit-touch-callout:none] bg-white p-4 text-slate-900 shadow-xl">{children}</div>
    </>
  );
}

/** All the emojis, in groups. */
export function EmojiGrid({ onPick }: { onPick: (emoji: string) => void }) {
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => setRecent(recentEmojis(16)), []);
  const groups = [...(recent.length ? [{ name: "Recently used", list: recent }] : []), { name: "Team favorites", list: QUICK }, ...GROUPS];
  return (
    <div className="max-h-[50vh] overflow-y-auto overscroll-contain">
      {groups.map((g) => (
        <div key={g.name} className="mb-2">
          <div className="sticky top-0 bg-white py-1 text-xs font-semibold uppercase tracking-wide text-slate-400">{g.name}</div>
          <div className="grid grid-cols-8 gap-0.5">
            {g.list.map((e) => (
              <button key={e} type="button" onClick={() => onPick(e)} aria-label={e} className="flex aspect-square items-center justify-center rounded-lg text-2xl hover:bg-slate-100 active:bg-slate-200">{e}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export type MenuAction = { label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean; /** Big button under the emojis (Reply, Copy). */ tile?: boolean };

/** Hard-press menu: quick emojis on top (+ for all), then actions. */
export function MessageMenu({ preview, mineEmojis, startWithGrid, onReact, actions, onClose }: {
  preview: string; mineEmojis: string[]; startWithGrid?: boolean; onReact: (emoji: string) => void; actions: MenuAction[]; onClose: () => void;
}) {
  const [grid, setGrid] = useState(!!startWithGrid);
  const tiles = actions.filter((a) => a.tile), rows = actions.filter((a) => !a.tile);
  return (
    <Sheet label={grid ? "Add a reaction" : "Message options"} onClose={onClose}>
      {preview && <p className="mb-3 line-clamp-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{preview}</p>}
      {grid ? (
        <>
          <div className="mb-2 flex items-center justify-between">
            <span className="font-semibold">Add a reaction</span>
            <button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-3 py-1 text-sm text-slate-600">Close</button>
          </div>
          <EmojiGrid onPick={onReact} />
        </>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-8 gap-1">
            {QUICK.map((e) => (
              <button key={e} type="button" onClick={() => onReact(e)} aria-label={`React with ${e}`} aria-pressed={mineEmojis.includes(e)}
                className="flex aspect-square max-h-11 w-full items-center justify-center justify-self-center rounded-full bg-slate-100 text-[22px] active:scale-95 aria-pressed:bg-violet-100 aria-pressed:ring-2 aria-pressed:ring-violet-400">{e}</button>
            ))}
            <button type="button" onClick={() => setGrid(true)} aria-label="More emojis" className="flex aspect-square max-h-11 w-full items-center justify-center justify-self-center rounded-full bg-slate-100 text-slate-600">
              <AddReactionIcon className="h-6 w-6" />
            </button>
          </div>
          {tiles.length > 0 && (
            <div className="mb-3 grid gap-2" style={{ gridTemplateColumns: `repeat(${tiles.length}, minmax(0, 1fr))` }}>
              {tiles.map((a) => (
                <button key={a.label} type="button" onClick={a.onClick} className="flex flex-col items-center gap-1 rounded-xl bg-slate-100 py-3 text-sm font-semibold text-slate-800 active:bg-slate-200">
                  <span className="text-slate-700">{a.icon}</span>{a.label}
                </button>
              ))}
            </div>
          )}
          {rows.length > 0 && <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
            {rows.map((a) => (
              <button key={a.label} type="button" onClick={a.onClick} className={`flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] hover:bg-slate-50 ${a.danger ? "text-red-600" : "text-slate-800"}`}>
                <span className="flex w-6 justify-center text-lg">{a.icon}</span>{a.label}
              </button>
            ))}
          </div>}
          <button type="button" onClick={onClose} className="mt-3 w-full rounded-xl border border-slate-300 py-2.5 text-slate-600">Cancel</button>
        </>
      )}
    </Sheet>
  );
}

/** Who reacted, one emoji at a time (tabs across the top, like Slack). */
export function WhoReacted({ reactions, first, meId, onClose }: { reactions: ChatReactionGroup[]; first: string; meId: string; onClose: () => void }) {
  const [tab, setTab] = useState(reactions.some((g) => g.emoji === first) ? first : reactions[0]?.emoji);
  const g = reactions.find((x) => x.emoji === tab);
  return (
    <Sheet label="Reactions" onClose={onClose}>
      <div className="mb-3 flex items-center justify-between"><span className="font-semibold">Reactions</span>
        <button type="button" onClick={onClose} className="rounded-full border border-slate-300 px-3 py-1 text-sm text-slate-600">Close</button></div>
      <div className="mb-3 flex gap-1 overflow-x-auto">
        {reactions.map((x) => (
          <button key={x.emoji} type="button" onClick={() => setTab(x.emoji)} aria-pressed={x.emoji === tab}
            className="flex shrink-0 items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm aria-pressed:border-violet-400 aria-pressed:bg-violet-50 aria-pressed:text-violet-800">
            <span className="text-base">{x.emoji}</span><b className="tabular-nums">{x.users.length}</b>
          </button>
        ))}
      </div>
      <ul className="max-h-[45vh] overflow-y-auto">
        {g?.users.map((u) => (
          <li key={u.id} className="flex items-center gap-3 py-2"><Avatar id={u.id} name={u.name} size={32} /><span className="font-medium">{u.id === meId ? `${u.name} (you)` : u.name}</span></li>
        ))}
      </ul>
    </Sheet>
  );
}

export function ReplyIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5Z" /><path d="M8.5 10h7M8.5 13.5h4.5" />
    </svg>
  );
}
export function CopyIcon({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="8.5" y="8.5" width="12" height="12" rx="2.5" /><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5" />
    </svg>
  );
}
