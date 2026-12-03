"use client";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Saves in flight: fetches that aren't a GET (server actions and API saves) started within a second of a tap, click,
 * Enter or form submit, so background checks (texts every 15 seconds and the like) never flash the bar. The fetch is
 * wrapped once so the progress bar can show while a save runs and stop the moment it comes back.
 */
let saving = 0, lastTouch = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
function trackSaves() {
  const w = window as typeof window & { __ryzeSaves?: boolean };
  if (w.__ryzeSaves) return;
  w.__ryzeSaves = true;
  const touch = () => { lastTouch = Date.now(); };
  document.addEventListener("click", touch, true);
  document.addEventListener("submit", touch, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Enter") touch(); }, true);
  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    if (method === "GET" || method === "HEAD" || Date.now() - lastTouch > 1000) return orig(input, init);
    saving++; notify();
    return orig(input, init).finally(() => { saving--; notify(); });
  };
}

const clearBusy = () => document.querySelectorAll("[data-busy]").forEach((el) => el.removeAttribute("data-busy"));

/**
 * A thin bar across the top the moment someone clicks a link or saves a form inside the CRM, until the next screen
 * shows or the save comes back, so a tap never feels ignored. Speed check (2026-12-03): the button that was tapped
 * to save also dims until the save is done, so it can't be tapped twice (e.g. two quotes from one Create tap).
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [navActive, setNavActive] = useState(false);
  const [saveActive, setSaveActive] = useState(false);

  useEffect(() => { setNavActive(false); clearBusy(); }, [pathname, search]);

  useEffect(() => {
    trackSaves();
    let submitAt = 0, sawSave = false, done: ReturnType<typeof setTimeout> | undefined;
    const onSaves = () => {
      if (saving > 0) { sawSave = true; clearTimeout(done); setSaveActive(true); return; }
      // Give React a moment to draw the saved result before the bar and dimmed button go away.
      done = setTimeout(() => { setSaveActive(false); clearBusy(); }, 120);
    };
    listeners.add(onSaves);

    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      setNavActive(true);
    }
    function onSubmit(e: SubmitEvent) {
      const form = e.target as HTMLFormElement;
      if (form.target === "_blank" || form.hasAttribute("data-no-busy")) return;
      const btn = e.submitter;
      if (btn && !btn.hasAttribute("data-no-busy")) btn.setAttribute("data-busy", "1");
      submitAt = Date.now(); sawSave = false;
      // A form that doesn't save anything (a search box, a client-only form) never starts a save: un-dim its button.
      setTimeout(() => { if (!sawSave && saving === 0 && Date.now() - submitAt >= 500) clearBusy(); }, 500);
    }
    document.addEventListener("click", onClick);
    document.addEventListener("submit", onSubmit);
    return () => {
      listeners.delete(onSaves);
      clearTimeout(done);
      document.removeEventListener("click", onClick);
      document.removeEventListener("submit", onSubmit);
    };
  }, []);

  const active = navActive || saveActive;
  // Safety net: never leave the bar running if a navigation is cancelled.
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => { setNavActive(false); setSaveActive(false); clearBusy(); }, 15000);
    return () => clearTimeout(t);
  }, [active]);

  return (
    <div aria-hidden className={`fixed inset-x-0 top-0 z-50 h-1 overflow-hidden transition-opacity ${active ? "opacity-100" : "opacity-0"}`}>
      <div className="h-full w-1/3 bg-violet-500 animate-[navprogress_1s_ease-in-out_infinite]" />
    </div>
  );
}
