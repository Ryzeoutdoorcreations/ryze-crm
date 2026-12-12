"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

type Suggestion = { id: string; main: string; rest: string };

/**
 * Street, city and zip boxes. When address lookup is on, typing in the street box shows suggested addresses;
 * tapping one fills in all three. You can always just type the address by hand.
 */
export function AddressFields({ lookup, big, initial, endpoint = "/api/address", extra, inputClass }: {
  lookup: boolean; big?: boolean; initial?: { street?: string | null; city?: string | null; zip?: string | null };
  /** The public booking page uses /api/public/address with its signed form ticket in `extra`. */
  endpoint?: string; extra?: Record<string, string>; inputClass?: string;
}) {
  const cls = inputClass ?? (big ? "w-full rounded-lg border border-slate-300 px-4 py-3 text-lg" : "w-full rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm");
  const [street, setStreet] = useState(initial?.street ?? ""), [city, setCity] = useState(initial?.city ?? ""), [zip, setZip] = useState(initial?.zip ?? "");
  const [list, setList] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1); // the suggestion picked out with the arrow keys
  const session = useRef("");
  const picked = useRef(!!initial?.street); // a filled-in address shouldn't pop up suggestions
  const box = useRef<HTMLDivElement>(null);
  const streetRef = useRef<HTMLInputElement>(null);
  const uid = useId();

  useEffect(() => {
    if (!lookup || picked.current) { picked.current = false; return; }
    if (street.trim().length < 3) { setList([]); return; }
    if (!session.current) session.current = crypto.randomUUID();
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`${endpoint}?${new URLSearchParams({ ...extra, q: street, session: session.current })}`, { signal: ctl.signal });
        const j = await r.json();
        setList(j.suggestions ?? []); setHi(-1);
        // Only pop the list up while they're still in the street box (Tab may have moved them on already).
        setOpen(document.activeElement === streetRef.current);
      } catch { /* typing on, or offline: the box still works by hand */ }
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [street, lookup, endpoint]); // eslint-disable-line react-hooks/exhaustive-deps

  // After "Save and next" React clears the form; clear these boxes with it.
  useEffect(() => {
    const form = box.current?.closest("form");
    const clear = () => { setStreet(""); setCity(""); setZip(""); setList([]); };
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  useEffect(() => {
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  // Keyboard on a computer: arrows move through the suggestions, Enter picks one (instead of sending the form),
  // Escape closes the list, and Tab just moves on to City like any other box (David, 2026-12-09).
  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    const shown = open && list.length > 0;
    if (!shown) { if (e.key === "ArrowDown" && list.length) { e.preventDefault(); setOpen(true); setHi(0); } return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((i) => (i + 1) % list.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((i) => (i <= 0 ? list.length - 1 : i - 1)); }
    else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(list[hi], true); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (e.key === "Tab") setOpen(false);
  }

  /** `fromKeys`: picked with Enter in the street box, so Tab from there carries on to City as normal. */
  async function pick(s: Suggestion, fromKeys = false) {
    setOpen(false); setList([]); setHi(-1);
    // A clicked suggestion disappears with the list, which would drop the cursor to the top of the page.
    // Keep it in the street box so the next Tab goes on to City / Zip and the rest of the form.
    if (!fromKeys) streetRef.current?.focus();
    picked.current = true; setStreet(s.main);
    try {
      const r = await fetch(`${endpoint}?${new URLSearchParams({ ...extra, id: s.id, session: session.current })}`);
      const { address } = await r.json();
      if (address) { picked.current = true; setStreet(address.street || s.main); setCity(address.city); setZip(address.zip); }
    } catch { /* keep what they picked; city and zip can be typed */ }
    session.current = ""; // the next address is a new lookup
  }

  return (
    <>
      <div ref={box} className="relative">
        <input ref={streetRef} name="street" value={street} onKeyDown={onKey} onChange={(e) => setStreet(e.target.value)} onFocus={() => list.length && setOpen(true)}
          placeholder={lookup ? "Start typing the address…" : "Street address"} autoComplete="off" className={cls}
          role="combobox" aria-controls={`${uid}-list`} aria-expanded={open && list.length > 0} aria-autocomplete="list"
          aria-activedescendant={open && hi >= 0 && list[hi] ? `${uid}-${hi}` : undefined} />
        {open && list.length > 0 && (
          <ul id={`${uid}-list`} role="listbox" className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
            {list.map((s, i) => (
              <li key={s.id} id={`${uid}-${i}`} role="option" aria-selected={i === hi}>
                {/* Out of the Tab order: Tab goes from Street to City; the arrow keys reach these. */}
                <button type="button" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}
                  className={`block w-full px-4 text-left hover:bg-violet-50 active:bg-violet-100 ${i === hi ? "bg-violet-50" : ""} ${big ? "py-3" : "py-2.5"}`}>
                  <span className={`block font-medium text-slate-900 ${big ? "text-lg" : "text-sm"}`}>{s.main}</span>
                  <span className={`block text-slate-500 ${big ? "text-base" : "text-xs"}`}>{s.rest}</span>
                </button>
              </li>
            ))}
            <li className="px-4 py-1.5 text-right text-[10px] text-slate-400">powered by Google</li>
          </ul>
        )}
      </div>
      <div className={big ? "grid grid-cols-[1fr_8rem] gap-3" : "flex gap-2"}>
        <input name="city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" autoComplete="off" className={cls} />
        <input name="zip" value={zip} onChange={(e) => setZip(e.target.value)} placeholder="Zip" inputMode="numeric" autoComplete="off" className={big ? cls : `${cls} !w-24`} />
      </div>
    </>
  );
}
