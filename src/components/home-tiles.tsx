"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { moveTile, orderTiles } from "@/lib/home-tiles";
import { saveHomeTileOrder } from "@/lib/home-tiles-actions";

type Tile = { href: string; label: string; icon: string };
type Drag = { href: string; x: number; y: number; dx: number; dy: number; w: number; h: number };

/** The last tile stretches to fill its row, so the grid never ends with one lonely tile (2 columns on a phone, 3 on an iPad, 4 on desktop). */
const PHONE = ["", "col-span-2"], IPAD = ["sm:col-span-1", "sm:col-span-3", "sm:col-span-2"], DESK = ["lg:col-span-1", "lg:col-span-4", "lg:col-span-3", "lg:col-span-2"];
const lastSpan = (n: number) => [PHONE[n % 2], IPAD[n % 3], DESK[n % 4]].join(" ");

/** Dragging this close to the top or bottom of the screen scrolls the page (leaves room for the top bar and bottom tabs). */
const EDGE_TOP = 130, EDGE_BOTTOM = 170, SCROLL_STEP = 12;

/**
 * The home page's "Go to" tiles. "Move tiles" lets each person put them in their own order (David 2026-12-23): drag a tile
 * by its handle, or tap ⤒ to send it to the top. Every move saves by itself.
 */
export function HomeTiles({ tiles, saved }: { tiles: Tile[]; saved: string[] }) {
  const [order, setOrder] = useState(saved);
  const [editing, setEditing] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  // Where each tile shows while one is being dragged. The tiles stay put in the page itself (only their CSS order
  // changes) until it's dropped: moving the element under a finger can make a phone cancel the touch.
  const [live, setLive] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);

  const shown = orderTiles(tiles, order);
  const hrefs = shown.map((t) => t.href);
  const dragged = drag && shown.find((t) => t.href === drag.href);

  async function save(next: string[]) {
    setOrder(next);
    setFailed(false);
    const ok = await saveHomeTileOrder(next).catch(() => false);
    if (!ok) setFailed(true);
  }

  function pickUp(e: React.PointerEvent<HTMLElement>, href: string) {
    if (e.button !== 0 || stopDrag.current) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    const box = e.currentTarget.closest("[data-tile]")!.getBoundingClientRect();
    const id = e.pointerId;
    const d: Drag = { href, x: e.clientX, y: e.clientY, dx: e.clientX - box.left, dy: e.clientY - box.top, w: box.width, h: box.height };
    let now = hrefs;
    let frame = 0;
    setDrag(d);
    setLive(now);

    const place = () => {
      // The middle of the floating tile decides the spot (the finger is on the handle, in its corner).
      const over = document.elementFromPoint(d.x - d.dx + d.w / 2, d.y - d.dy + d.h / 2)?.closest<HTMLElement>("[data-tile]")?.dataset.tile;
      if (!over || over === href) return;
      now = moveTile(now, href, now.indexOf(over));
      setLive(now);
    };
    const tick = () => {
      const area = grid.current?.getBoundingClientRect();
      const bottom = window.innerHeight - EDGE_BOTTOM;
      // Only while there are more tiles that way, so the page never runs past the first or last row.
      const by = !area ? 0 : d.y < EDGE_TOP && area.top < EDGE_TOP ? -SCROLL_STEP : d.y > bottom && area.bottom > bottom ? SCROLL_STEP : 0;
      if (by) { window.scrollBy(0, by); place(); }
      frame = requestAnimationFrame(tick);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      d.x = ev.clientX; d.y = ev.clientY;
      setDrag({ ...d });
      place();
    };
    const finish = (keep: boolean) => {
      stopDrag.current?.();
      setDrag(null);
      setLive(null);
      if (keep && now.join() !== hrefs.join()) void save(now);
    };
    const onUp = (ev: PointerEvent) => { if (ev.pointerId === id) finish(true); };
    const onCancel = (ev: PointerEvent) => { if (ev.pointerId === id) finish(false); };
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") finish(false); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    frame = requestAnimationFrame(tick);
    stopDrag.current = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      stopDrag.current = null;
    };
  }

  /** Arrow keys on the handle move the tile one spot. */
  function onHandleKey(e: React.KeyboardEvent, href: string) {
    const by = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    if (!by || drag) return;
    e.preventDefault();
    const to = hrefs.indexOf(href) + by;
    if (to >= 0 && to < hrefs.length) void save(moveTile(hrefs, href, to));
  }

  return (
    <section data-keep-scroll="off">
      <div className={`mb-2 flex items-center gap-2 ${editing ? "sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-20 -mx-2 rounded-xl bg-slate-50 px-2 py-2" : ""}`}>
        <h2 className="flex-1 font-semibold text-slate-900">{editing ? "Move tiles" : "Go to"}</h2>
        {editing && order.length > 0 && (
          <button type="button" onClick={() => void save([])} className="min-h-11 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-slate-100">Reset</button>)}
        <button type="button" onClick={() => setEditing(!editing)}
          className={`min-h-11 rounded-lg px-4 text-sm font-semibold ${editing ? "bg-violet-700 text-white hover:bg-violet-800" : "text-violet-700 hover:bg-violet-50"}`}>
          {editing ? "Done" : "Move tiles"}</button>
      </div>
      {editing && <p className="mb-3 text-sm text-slate-600">Drag a tile by its ⠿ handle, or tap ⤒ to send it to the top. Only your home page changes.</p>}
      {failed && <p role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-900">That move didn&rsquo;t save. Check your signal, then move the tile again.</p>}

      <div ref={grid} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((t, i) => editing ? (
          <div key={t.href} data-tile={t.href} style={live ? { order: live.indexOf(t.href) } : undefined}
            className={`flex h-32 select-none flex-col justify-between rounded-2xl border bg-white p-4 ${drag?.href === t.href ? "border-dashed border-violet-300 opacity-40" : "border-slate-200"}`}>
            <span className="-mr-2 -mt-2 flex items-start">
              <span aria-hidden className="mt-2 flex-1 text-2xl">{t.icon}</span>
              {i > 0 && (
                <button type="button" onClick={() => void save(moveTile(hrefs, t.href, 0))} aria-label={`Send ${t.label} to the top`}
                  className="h-11 w-10 rounded-lg text-xl text-slate-500 hover:bg-slate-100">⤒</button>)}
              <button type="button" onPointerDown={(e) => pickUp(e, t.href)} onKeyDown={(e) => onHandleKey(e, t.href)} aria-label={`Move ${t.label}. Drag, or use the arrow keys.`}
                className="h-11 w-11 cursor-grab touch-none rounded-lg bg-slate-100 text-xl text-slate-600 active:cursor-grabbing">⠿</button>
            </span>
            <span className="font-medium leading-snug text-slate-900">{t.label}</span>
          </div>
        ) : (
          <Link key={t.href} href={t.href} className={`${i === shown.length - 1 ? lastSpan(shown.length) : ""} flex min-h-24 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 transition active:scale-[0.98] hover:border-violet-300 hover:shadow-sm`}>
            <span aria-hidden className="text-2xl">{t.icon}</span>
            <span className="font-medium text-slate-900">{t.label}</span>
          </Link>))}
      </div>

      {drag && dragged && (
        <div aria-hidden style={{ left: drag.x - drag.dx, top: drag.y - drag.dy, width: drag.w, height: drag.h }}
          className="pointer-events-none fixed z-50 flex rotate-2 flex-col justify-between rounded-2xl border-2 border-violet-500 bg-white p-4 shadow-xl">
          <span className="text-2xl">{dragged.icon}</span>
          <span className="font-medium leading-snug text-slate-900">{dragged.label}</span>
        </div>)}
    </section>
  );
}
