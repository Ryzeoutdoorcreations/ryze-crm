"use client";
import { useEffect } from "react";

/**
 * Puts the cursor in a form's first box on a computer, so a setter can start typing and Tab through the form
 * without first clicking (David, 2026-12-09). Marks boxes with `data-autofocus`; the first one that's still empty wins
 * (e.g. the Event picker on Event sign-up when no event is picked yet, else First name).
 * Runs again after the form clears itself ("Save and next"). Phones and iPads are left alone, so the keyboard
 * doesn't pop up over the page.
 */
export function FocusFirst({ form = "lead-form" }: { form?: string }) {
  useEffect(() => {
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const el = document.querySelector<HTMLFormElement>(`form[data-tour="${form}"]`);
    if (!el) return;
    const go = () => {
      const boxes = [...el.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-autofocus]")];
      const target = boxes.find((b) => !b.value) ?? boxes[boxes.length - 1];
      target?.focus({ preventScroll: true });
    };
    // Only when nothing else has the cursor yet (don't steal it from someone already typing somewhere).
    if (document.activeElement === document.body || !document.activeElement) go();
    // After a reset React fills the defaults back in on the next tick.
    const onReset = () => setTimeout(go, 0);
    el.addEventListener("reset", onReset);
    return () => el.removeEventListener("reset", onReset);
  }, [form]);
  return null;
}
