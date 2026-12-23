"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendRecapAction } from "@/app/(app)/meetings/actions";

type Action = { id: string; title: string; detail: string | null; dueDay: string | null; assigneeIds: string[]; done: boolean };
type Plan = { channelId: string; body: string; sent?: boolean };
const box = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base";

/** The host's check before anything goes out: fix, add or remove action items and team plans, then Send. */
export function RecapReview({ id, summary: s0, actions: a0, plans: p0, people, channels }: { id: string; summary: string; actions: Action[]; plans: Plan[]; people: { id: string; name: string }[]; channels: { id: string; name: string; private: boolean }[] }) {
  const router = useRouter();
  const [summary, setSummary] = useState(s0);
  const [actions, setActions] = useState(a0);
  const [plans, setPlans] = useState(p0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = new Map(people.map((p) => [p.id, p.name]));
  const edit = (i: number, x: Partial<Action>) => setActions((l) => l.map((a, n) => (n === i ? { ...a, ...x } : a)));
  const nobody = actions.filter((a) => !a.assigneeIds.length && a.title.trim()).length;
  const tasks = actions.filter((a) => a.assigneeIds.length && a.title.trim()).length;
  const open = channels.filter((c) => !plans.some((p) => p.channelId === c.id));
  const send = async () => {
    setBusy(true); setError("");
    const r = await sendRecapAction(id, { summary, actions, plans: plans.filter((p) => !p.sent) }).catch(() => ({ error: "That didn't go through. Check your signal and tap Send again." }));
    setBusy(false);
    if (r.error) setError(r.error); else router.refresh();
  };
  return (
    <div className="space-y-5" data-testid="recap-review">
      <label className="block space-y-1.5"><span className="font-semibold text-slate-900">Summary</span><textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={5} className={box} /></label>

      <section className="space-y-3">
        <div><h3 className="font-semibold text-slate-900">Action items</h3><p className="text-sm text-slate-600">Each one becomes a task for the people on it, with an alert on their phone. No date means a week from today.</p></div>
        {actions.map((a, i) => (
          <div key={a.id} className={`space-y-2.5 rounded-2xl border p-3 ${a.assigneeIds.length ? "border-slate-200" : "border-amber-300 bg-amber-50"}`} data-testid="action-item">
            {a.done && <p className="text-sm font-medium text-green-700">Already sent as a task</p>}
            <div className="flex gap-2"><textarea value={a.title} disabled={a.done} rows={a.title.length > 28 ? 2 : 1} onChange={(e) => edit(i, { title: e.target.value.replace(/\n/g, " ") })} aria-label="What needs doing" placeholder="What needs doing" className={`${box} font-medium`} />
              {!a.done && <button type="button" aria-label="Remove this action item" onClick={() => setActions((l) => l.filter((_, n) => n !== i))} className="h-11 w-11 shrink-0 rounded-xl border border-slate-300 bg-white text-slate-600">✕</button>}</div>
            <textarea value={a.detail ?? ""} disabled={a.done} onChange={(e) => edit(i, { detail: e.target.value })} rows={2} aria-label="Details" placeholder="Details" className={`${box} text-sm`} />
            <div className="flex flex-wrap items-center gap-1.5">
              {a.assigneeIds.map((p) => <button key={p} type="button" disabled={a.done} onClick={() => edit(i, { assigneeIds: a.assigneeIds.filter((x) => x !== p) })} className="min-h-10 rounded-full bg-violet-100 px-3 text-sm font-medium text-violet-900">{name.get(p) ?? "Someone"}{!a.done && " ✕"}</button>)}
              {!a.done && <select value="" aria-label="Add a person" onChange={(e) => e.target.value && edit(i, { assigneeIds: [...a.assigneeIds, e.target.value] })} className="min-h-10 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-700">
                <option value="">{a.assigneeIds.length ? "Add someone" : "Who does this?"}</option>{people.filter((p) => !a.assigneeIds.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
              <input type="date" value={a.dueDay ?? ""} disabled={a.done} onChange={(e) => edit(i, { dueDay: e.target.value || null })} aria-label="Due date" className="min-h-10 rounded-full border border-slate-300 bg-white px-3 text-sm text-slate-700" />
            </div>
          </div>))}
        <button type="button" onClick={() => setActions((l) => [...l, { id: `new-${crypto.randomUUID()}`, title: "", detail: null, dueDay: null, assigneeIds: [], done: false }])} className="w-full rounded-xl border border-dashed border-slate-400 px-4 py-3 text-sm font-medium text-slate-700">+ Add an action item</button>
      </section>

      {(plans.length > 0 || open.length > 0) && (
        <section className="space-y-3">
          <div><h3 className="font-semibold text-slate-900">Team plans</h3><p className="text-sm text-slate-600">Posted in each team&apos;s Messages channel, from you.</p></div>
          {plans.map((p, i) => (
            <div key={p.channelId} className="space-y-2 rounded-2xl border border-slate-200 p-3" data-testid="team-plan">
              <div className="flex items-center justify-between"><span className="font-medium text-slate-900">#{channels.find((c) => c.id === p.channelId)?.name ?? "channel"}</span>
                {p.sent ? <span className="text-sm font-medium text-green-700">Already posted</span> : <button type="button" onClick={() => setPlans((l) => l.filter((_, n) => n !== i))} className="min-h-10 px-2 text-sm font-medium text-red-700">Don&apos;t post</button>}</div>
              <textarea value={p.body} disabled={p.sent} onChange={(e) => setPlans((l) => l.map((x, n) => (n === i ? { ...x, body: e.target.value } : x)))} rows={5} aria-label="Team plan" className={box} />
            </div>))}
          {open.length > 0 && <select value="" aria-label="Add a team plan" onChange={(e) => e.target.value && setPlans((l) => [...l, { channelId: e.target.value, body: "" }])} className="w-full rounded-xl border border-dashed border-slate-400 bg-white px-3 py-3 text-sm font-medium text-slate-700">
            <option value="">+ Post a plan in another channel</option>{open.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select>}
        </section>)}

      {nobody > 0 && <p className="text-sm text-amber-900">{nobody} action item{nobody === 1 ? " has" : "s have"} nobody on {nobody === 1 ? "it" : "them"}. {nobody === 1 ? "It'll" : "They'll"} show in the recap but won&apos;t become a task.</p>}
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      <button type="button" disabled={busy} onClick={() => void send()} className="w-full rounded-xl bg-violet-700 px-4 py-3.5 text-base font-semibold text-white disabled:opacity-60">
        {busy ? "Sending" : `Send recap${tasks ? `, ${tasks} task${tasks === 1 ? "" : "s"}` : ""}${plans.filter((p) => !p.sent && p.body.trim()).length ? ` and team plans` : ""}`}</button>
    </div>
  );
}
