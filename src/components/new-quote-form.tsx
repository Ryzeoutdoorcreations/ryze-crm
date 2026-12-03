"use client";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { createQuote } from "@/app/(app)/quotes/actions";

/** Links to this hash open the New quote box on the customer page at once, with no trip to the server. */
export const NEW_QUOTE_HASH = "#new-quote";

function CreateButton() {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="shrink-0 rounded-lg bg-violet-700 px-4 text-sm font-medium text-white disabled:opacity-70">
      {pending ? "Creating…" : "Create quote"}
    </button>
  );
}

/**
 * The New quote box on a customer page. Speed check (2026-12-03): "＋ New" used to reload the whole customer page
 * just to show this box. Now any link to #new-quote (the Quotes "＋ New" link, the desktop New menu) opens it
 * instantly, and Create quote shows "Creating…" and can't be tapped twice.
 */
export function NewQuoteForm({ customerId, inputClass, initialOpen = false, alwaysOpen = false, className, cancelable = false }: {
  customerId: string; inputClass: string; initialOpen?: boolean; alwaysOpen?: boolean; className: string; cancelable?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen || alwaysOpen);
  const inputRef = useRef<HTMLInputElement>(null);
  const wantFocus = useRef(false);

  useEffect(() => {
    const show = () => { wantFocus.current = true; setOpen(true); };
    if (location.hash === NEW_QUOTE_HASH) show();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || new URL(a.href, location.href).hash !== NEW_QUOTE_HASH) return;
      const url = new URL(a.href, location.href);
      if (url.pathname !== location.pathname || url.search !== location.search) return; // another tab: the page opens with the hash
      e.preventDefault();
      a.closest("details")?.removeAttribute("open");
      show();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    if (!open || !wantFocus.current || !el) return;
    wantFocus.current = false;
    if (el.offsetParent === null) return; // the phone and desktop layouts each have a copy: only focus the one on screen
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.focus({ preventScroll: true });
  }, [open]);

  if (!open) return null;
  const close = () => {
    setOpen(false);
    if (location.hash === NEW_QUOTE_HASH) history.replaceState(history.state, "", location.pathname + location.search);
  };
  return (
    <form action={createQuote} data-tour="new-quote" className={className}>
      <input type="hidden" name="customerId" value={customerId} />
      <input ref={inputRef} name="title" placeholder="Project title, e.g. Backyard turf and pavers" className={`min-w-0 flex-1 ${inputClass}`} />
      <CreateButton />
      {cancelable && !alwaysOpen && (
        <button type="button" onClick={close} className="rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">Cancel</button>
      )}
    </form>
  );
}
