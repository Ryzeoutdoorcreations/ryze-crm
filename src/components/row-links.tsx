"use client";
import { useEffect } from "react";

/**
 * Tapping anywhere on a table row opens what the row is about (the row's first link), not just its name.
 * Rows with form fields are left alone, and taps on links, buttons and fields keep doing their own thing.
 */
export function RowLinks() {
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const t = e.target as Element;
      if (t.closest("a, button, input, select, textarea, label, summary, details")) return;
      const row = t.closest("main tbody tr");
      if (!row || row.querySelector("input, select, textarea, button, form")) return;
      if (window.getSelection()?.toString()) return; // they were selecting text
      const link = row.querySelector<HTMLAnchorElement>("a[href]");
      if (link && link.target !== "_blank") link.click();
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
