import { moveAction } from "@/app/(app)/academy/actions";

/** ↑ ↓ buttons that reorder a category, course, module or lesson. */
export function Move({ kind, id, ret, first, last }: { kind: "category" | "course" | "module" | "lesson"; id: string; ret: string; first?: boolean; last?: boolean }) {
  return (
    <form action={moveAction} className="flex shrink-0 gap-1">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><input type="hidden" name="ret" value={ret} />
      <button name="dir" value="up" disabled={first} aria-label="Move up" className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30">↑</button>
      <button name="dir" value="down" disabled={last} aria-label="Move down" className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 disabled:opacity-30">↓</button>
    </form>
  );
}
