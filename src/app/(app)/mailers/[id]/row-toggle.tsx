"use client";
import { useTransition } from "react";
import { toggleHomeAction } from "../actions";

export function RowToggle({ id, excluded }: { id: string; excluded: boolean }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => toggleHomeAction(id, !excluded))}
      className={`h-10 shrink-0 rounded-lg px-3 text-sm font-semibold disabled:opacity-50 ${excluded ? "bg-violet-50 text-violet-800" : "border border-slate-300 text-slate-700"}`}>
      {pending ? "…" : excluded ? "Add back" : "Leave off"}
    </button>
  );
}
