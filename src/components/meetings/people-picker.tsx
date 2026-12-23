"use client";
import { useMemo, useState } from "react";

type Group = { role: string; members: { id: string; name: string }[] };

/** Who to invite: tap a team to add everyone on it, or tap people one by one. */
export function PeoplePicker({ groups, picked = [], hostId, label = "Who's invited" }: { groups: Group[]; picked?: string[]; hostId: string; label?: string }) {
  const teams = useMemo(() => groups.map((g) => ({ ...g, members: g.members.filter((m) => m.id !== hostId) })).filter((g) => g.members.length), [groups, hostId]);
  const everyone = useMemo(() => teams.flatMap((g) => g.members.map((m) => m.id)), [teams]);
  const [on, setOn] = useState(() => new Set(picked.filter((id) => everyone.includes(id))));
  const [q, setQ] = useState("");
  const all = (ids: string[]) => ids.length > 0 && ids.every((id) => on.has(id));
  const toggle = (ids: string[]) => setOn((cur) => { const next = new Set(cur), add = !ids.every((id) => next.has(id)); for (const id of ids) if (add) next.add(id); else next.delete(id); return next; });
  const chip = (active: boolean) => `min-h-10 rounded-full border px-3 text-sm ${active ? "border-violet-500 bg-violet-100 font-medium text-violet-900" : "border-slate-300 bg-white text-slate-700"}`;
  const find = q.trim().toLowerCase();
  return (
    <fieldset className="space-y-3">
      <legend className="flex w-full items-baseline justify-between text-sm font-medium text-slate-700"><span>{label}</span><span className="font-normal text-slate-500" data-testid="picked-count">{on.size} picked</span></legend>
      {[...on].map((id) => <input key={id} type="hidden" name="people" value={id} />)}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={all(everyone)} onClick={() => toggle(everyone)} className={chip(all(everyone))}>Everyone</button>
        {teams.filter((g) => g.members.length > 1).map((g) => { const ids = g.members.map((m) => m.id); return (
          <button key={g.role} type="button" aria-pressed={all(ids)} onClick={() => toggle(ids)} className={chip(all(ids))}>All {g.role} ({ids.length})</button>); })}
      </div>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find someone" aria-label="Find someone" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base" />
      <div className="max-h-72 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
        {teams.map((g) => {
          const show = g.members.filter((m) => !find || m.name.toLowerCase().includes(find));
          return show.length > 0 && (
            <div key={g.role}>
              <p className="mb-1.5 text-xs font-medium text-slate-500">{g.role}</p>
              <div className="flex flex-wrap gap-1.5">{show.map((m) => <button key={m.id} type="button" aria-pressed={on.has(m.id)} onClick={() => toggle([m.id])} className={chip(on.has(m.id))}>{on.has(m.id) ? "✓ " : ""}{m.name}</button>)}</div>
            </div>);
        })}
      </div>
    </fieldset>
  );
}
