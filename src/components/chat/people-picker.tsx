"use client";
import { useState } from "react";
import { Avatar } from "./util";

/** Search and tick people; sends their ids as "userIds" with the form it sits in. */
export function PeoplePicker({ people, single }: { people: { id: string; name: string; role: string }[]; single?: boolean }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const term = q.trim().toLowerCase();
  const rows = people.filter((p) => !term || p.name.toLowerCase().includes(term) || p.role.toLowerCase().includes(term));
  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : single ? [id] : [...cur, id]));
  return (
    <div>
      {picked.map((id) => <input key={id} type="hidden" name="userIds" value={id} />)}
      {picked.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {picked.map((id) => (
            <button key={id} type="button" onClick={() => toggle(id)} className="rounded-full bg-violet-100 px-3 py-1 text-xs text-violet-800">
              {people.find((p) => p.id === id)?.name} ✕</button>
          ))}
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
      <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto">
        {rows.map((p) => (
          <li key={p.id}>
            <label className="flex cursor-pointer items-center gap-3 py-2">
              <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} className="h-5 w-5 accent-violet-700" />
              <Avatar id={p.id} name={p.name} size={32} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-900">{p.name}</span><span className="block text-xs text-slate-500">{p.role}</span></span>
            </label>
          </li>
        ))}
        {!rows.length && <li className="py-3 text-sm text-slate-500">Nobody matches.</li>}
      </ul>
    </div>
  );
}
