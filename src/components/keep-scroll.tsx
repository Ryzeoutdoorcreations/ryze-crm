"use client";
import { useEffect, useState } from "react";

/**
 * Stay where you were working after a save (David, 2026-12-04).
 *
 * Most saves finish by sending the screen back to its own address with a note (for example `/jobs/12?ok=Job saved.`).
 * Next.js treats that as a new screen: it shows the loading skeleton (src/app/(app)/loading.tsx), which is much shorter
 * than the real page, and then scrolls to the top. So after every save on a long page you had to scroll back down.
 *
 * Fix: when a form is submitted or a button is tapped, remember how far down the page was. If, within the next
 * 20 seconds and on the same screen, the page gets thrown back to the top (or the address changes because the save came
 * back), put it back where it was as soon as the page is tall enough again. It steps aside the moment you scroll
 * yourself, when you open a different screen, when the save sends you to a spot on the page (an address with #), and
 * for links (a tab or filter link still opens at the top, as before).
 *
 * Saves show their "Saved." or error note at the top of the page, which you no longer see when you stay put, so the
 * same note also pops up in a small banner above the bottom tabs (green for done, red for a problem).
 */
const ARM_MS = 20000;
const RESTORE_MS = 10000;

type Note = { text: string; ok: boolean; id: number };

/** The save's note from the address: ?ok=…, ?error=…, and named ones like ?adjok=… or ?adjerror=…. */
function noteFromUrl(): Omit<Note, "id"> | null {
  for (const [k, v] of new URLSearchParams(location.search)) {
    if (!v.trim()) continue;
    if (/error$/i.test(k)) return { text: v, ok: false };
    if (/ok$/i.test(k)) return { text: v, ok: true };
  }
  return null;
}

export function KeepScroll() {
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), note.ok ? 4000 : 9000);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    let shownFor = "";
    let armed: { y: number; path: string; url: string; hash: string; until: number } | null = null;
    let restoring = 0;
    let lastY = window.scrollY;

    const stopRestore = () => { if (restoring) cancelAnimationFrame(restoring); restoring = 0; };
    const disarm = () => { armed = null; stopRestore(); };

    const arm = () => {
      const y = window.scrollY;
      if (y < 120) { disarm(); return; } // already near the top: nothing to keep
      stopRestore();
      armed = { y, path: location.pathname, url: location.pathname + location.search, hash: location.hash, until: Date.now() + ARM_MS };
    };

    const onSubmit = () => arm();
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest) return;
      if (t.closest("a[href]")) { disarm(); return; } // links keep their normal behaviour
      if (t.closest("[data-keep-scroll='off']")) { disarm(); return; } // moving home tiles scrolls the page by itself
      if (t.closest("button, [role='button'], input[type='submit'], input[type='button']")) arm();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") { arm(); return; }
      const el = e.target as HTMLElement | null;
      const typing = el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (!typing && ["PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown", " "].includes(e.key)) disarm();
    };
    // You scrolled yourself: you're in charge again.
    const onUserScroll = () => disarm();

    const restore = () => {
      if (restoring || !armed) return;
      const target = armed;
      const giveUp = Date.now() + RESTORE_MS;
      const step = () => {
        restoring = 0;
        if (armed !== target || location.pathname !== target.path || Date.now() > giveUp) return;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (Math.abs(window.scrollY - target.y) <= 4 && max >= target.y - 4) { // back in place
          const n = noteFromUrl();
          if (n && shownFor !== location.href) { shownFor = location.href; setNote({ ...n, id: Date.now() }); }
          return;
        }
        if (max > window.scrollY) window.scrollTo(0, Math.min(target.y, max));
        restoring = requestAnimationFrame(step);
      };
      restoring = requestAnimationFrame(step);
    };

    const check = () => {
      const y = window.scrollY;
      const prev = lastY;
      lastY = y;
      if (!armed) return;
      if (Date.now() > armed.until && !restoring) { disarm(); return; }
      if (location.pathname !== armed.path) { disarm(); return; } // the save opened another screen
      if (location.hash && location.hash !== armed.hash) { disarm(); return; } // the save points to a spot on the page
      const urlChanged = location.pathname + location.search !== armed.url;
      const thrownToTop = y < 80 && prev - y > 150;
      if (y < armed.y - 150 && (thrownToTop || urlChanged || y < 80)) restore();
    };

    // Next.js changes the address with history.pushState/replaceState, which fires no event: watch for it.
    const origPush = history.pushState, origReplace = history.replaceState;
    history.pushState = function (...args: Parameters<History["pushState"]>) { const r = origPush.apply(this, args); queueMicrotask(check); return r; };
    history.replaceState = function (...args: Parameters<History["replaceState"]>) { const r = origReplace.apply(this, args); queueMicrotask(check); return r; };

    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", onUserScroll, { passive: true });
    window.addEventListener("touchmove", onUserScroll, { passive: true });
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("popstate", disarm);
    return () => {
      disarm();
      history.pushState = origPush;
      history.replaceState = origReplace;
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", onUserScroll);
      window.removeEventListener("touchmove", onUserScroll);
      window.removeEventListener("scroll", check);
      window.removeEventListener("popstate", disarm);
    };
  }, []);

  if (!note) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4">
      <button key={note.id} type="button" onClick={() => setNote(null)} role="status"
        className={`pointer-events-auto max-w-md rounded-xl border px-4 py-2.5 text-left text-sm shadow-lg ${note.ok ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-900"}`}>
        {note.text}
      </button>
    </div>
  );
}
