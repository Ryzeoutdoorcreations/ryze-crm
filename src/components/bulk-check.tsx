"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Ticks or unticks a group of checkboxes in the surrounding form at once.
 * `group` is matched against each checkbox's space-separated `data-groups`.
 * Shows as a checkbox (with a dash when only some are ticked) or as Select all / Deselect all buttons.
 */
function useGroup(group: string) {
  const ref = useRef<HTMLElement>(null);
  const [state, setState] = useState<"none" | "some" | "all">("none");

  const boxes = () => {
    const form = ref.current?.closest("form");
    if (!form) return [] as HTMLInputElement[];
    return Array.from(form.querySelectorAll<HTMLInputElement>("input[type=checkbox][data-groups]"))
      .filter((b) => b.dataset.groups!.split(" ").includes(group));
  };

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const update = () => {
      const list = boxes();
      const on = list.filter((b) => b.checked).length;
      setState(on === 0 ? "none" : on === list.length ? "all" : "some");
    };
    update();
    form.addEventListener("change", update);
    return () => form.removeEventListener("change", update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group]);

  const setAll = (checked: boolean) => {
    const list = boxes();
    list.forEach((b) => { b.checked = checked; });
    list[0]?.dispatchEvent(new Event("change", { bubbles: true }));
  };

  return { ref, state, setAll };
}

export function BulkCheckbox({ group, label, disabled, className = "" }: { group: string; label: string; disabled?: boolean; className?: string }) {
  const { ref, state, setAll } = useGroup(group);
  useEffect(() => {
    if (ref.current) (ref.current as HTMLInputElement).indeterminate = state === "some";
  }, [state, ref]);
  return (
    <input
      ref={ref as React.RefObject<HTMLInputElement>}
      type="checkbox"
      checked={state === "all"}
      onChange={() => setAll(state !== "all")}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`h-5 w-5 accent-slate-700 cursor-pointer ${className}`}
    />
  );
}

export function BulkButtons({ group, disabled, label }: { group: string; disabled?: boolean; label?: string }) {
  const { ref, state, setAll } = useGroup(group);
  const btn = "rounded-full border px-3 py-1.5 text-xs font-medium disabled:opacity-40";
  return (
    <span ref={ref as React.RefObject<HTMLSpanElement>} className="inline-flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => setAll(true)} disabled={disabled || state === "all"} className={`${btn} border-violet-300 text-violet-800 bg-violet-50`}>
        Select all{label ? ` ${label}` : ""}
      </button>
      <button type="button" onClick={() => setAll(false)} disabled={disabled || state === "none"} className={`${btn} border-slate-300 text-slate-700 bg-white`}>
        Deselect all{label ? ` ${label}` : ""}
      </button>
    </span>
  );
}
