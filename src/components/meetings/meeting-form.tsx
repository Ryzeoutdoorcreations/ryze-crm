"use client";
import { startTransition, useActionState } from "react";
import { saveMeetingAction, type FormState } from "@/app/(app)/meetings/actions";

/** The form around the schedule / meet now fields: shows what's wrong without losing what was typed. */
export function MeetingForm({ children, button }: { children: React.ReactNode; button: string }) {
  const [state, act, busy] = useActionState<FormState, FormData>(saveMeetingAction, {});
  return (
    // Submitted by hand: React clears uncontrolled fields after a form action, which would lose typing on an error.
    <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); startTransition(() => act(f)); }} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
      {children}
      {state.error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{state.error}</p>}
      <button disabled={busy} className="w-full rounded-xl bg-violet-700 px-4 py-3 text-base font-semibold text-white disabled:opacity-60 sm:w-auto">{busy ? "Saving" : button}</button>
    </form>
  );
}
