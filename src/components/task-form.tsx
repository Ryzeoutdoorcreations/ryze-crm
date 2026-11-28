"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createTaskAction, searchTaskCustomersAction } from "@/app/(app)/tasks/actions";

type Hit = { id: string; name: string; where: string };
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";

/** New task: title, due date (time optional), a client if wanted, teammates if wanted. */
export function TaskForm({ team, today, me, fixedCustomer }: { team: { id: string; name: string }[]; today: string; me: string; fixedCustomer?: Hit }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(""), [day, setDay] = useState(today), [time, setTime] = useState(""), [notes, setNotes] = useState("");
  const [q, setQ] = useState(""), [hits, setHits] = useState<Hit[]>([]), [client, setClient] = useState<Hit | null>(fixedCustomer ?? null);
  const [people, setPeople] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();

  useEffect(() => {
    if (client || q.trim().length < 2) { setHits([]); return; }
    let live = true;
    const t = setTimeout(async () => { const r = await searchTaskCustomersAction(q); if (live) setHits(r); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, client]);

  const reset = () => { setOpen(false); setTitle(""); setDay(today); setTime(""); setNotes(""); setQ(""); setClient(fixedCustomer ?? null); setPeople([]); setError(null); };
  const save = () => start(async () => {
    const res = await createTaskAction({ title, day, time, notes, customerId: client?.id ?? null, assigneeIds: people });
    if (res.error) setError(res.error); else { reset(); router.refresh(); }
  });

  if (!open) return <button type="button" onClick={() => setOpen(true)} className="rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white">+ New task</button>;
  return (
    <div className="w-full space-y-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3">
      <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What needs doing? e.g. Call back about HOA approval"
        className={`${input} w-full`} onKeyDown={(e) => { if (e.key === "Enter" && title.trim()) save(); }} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-slate-600">Due<input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={`${input} block`} /></label>
        <label className="text-xs text-slate-600">Time (optional)<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className={`${input} block`} /></label>
        <div className="relative grow text-xs text-slate-600">Client (optional)
          {client ? (
            <div className="flex items-center justify-between rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900">
              <span className="truncate">{client.name}{client.where && <span className="text-slate-500"> · {client.where}</span>}</span>
              {!fixedCustomer && <button type="button" onClick={() => { setClient(null); setQ(""); }} className="ml-2 text-xs text-violet-700">Change</button>}
            </div>
          ) : (
            <>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or address" className={`${input} block w-full`} />
              {hits.length > 0 && (
                <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-slate-200 bg-white text-sm shadow-lg">
                  {hits.map((h) => <li key={h.id}><button type="button" onClick={() => setClient(h)} className="w-full px-3 py-1.5 text-left text-slate-900 hover:bg-violet-50">
                    {h.name}{h.where && <span className="text-xs text-slate-500"> · {h.where}</span>}</button></li>)}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
      {team.length > 1 && (
        <div className="text-xs text-slate-600">Add teammates (optional)
          <div className="mt-1 flex flex-wrap gap-1.5">{team.filter((u) => u.id !== me).map((u) => {
            const on = people.includes(u.id);
            return <button key={u.id} type="button" onClick={() => setPeople(on ? people.filter((x) => x !== u.id) : [...people, u.id])}
              className={`rounded-full border px-2.5 py-1 text-xs ${on ? "border-violet-500 bg-violet-100 text-violet-900" : "border-slate-300 bg-white text-slate-700"}`}>{on ? "✓ " : ""}{u.name}</button>;
          })}</div>
        </div>
      )}
      <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Notes (optional)" className={`${input} w-full`} />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={!title.trim() || saving} onClick={save} className="rounded-md bg-violet-700 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50">{saving ? "Saving…" : "Add task"}</button>
        <button type="button" onClick={reset} className="text-sm text-slate-500">Cancel</button>
      </div>
    </div>
  );
}
