"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { callMeAction, confirmAction, rescheduleAction } from "./actions";

type Day = { date: string; slots: { time: string; label: string; iso: string }[] };
const BRAND = "#6d28d9";
const dayParts = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00-07:00`);
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", ...o });
  return { dow: f({ weekday: "short" }), day: f({ day: "numeric" }), month: f({ month: "short" }), long: f({ weekday: "long", month: "long", day: "numeric" }) };
};
const box = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-200";

function Done(p: { icon: string; tone: "green" | "violet"; title: string; body?: string; children?: React.ReactNode }) {
  return (
    <div className={`mt-6 rounded-2xl border p-5 text-center ${p.tone === "green" ? "border-green-200 bg-green-50" : "border-violet-200 bg-violet-50"}`}>
      <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full text-3xl text-white ${p.tone === "green" ? "bg-green-600" : "bg-violet-700"}`}>{p.icon}</div>
      <h2 className="mt-3 text-xl font-bold text-slate-900">{p.title}</h2>
      {p.body && <p className="mt-1 text-slate-700">{p.body}</p>}
      {p.children}
    </div>
  );
}

export function ConfirmPanel(p: { token: string; open: boolean; status: string; answer: string | null; newWhen: string | null; when: string; days: Day[]; canPick: boolean; phone: string; tel: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"ask" | "pick">("ask");
  const [day, setDay] = useState(p.days[0]?.date ?? "");
  const [start, setStart] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, run] = useTransition();
  const current = p.days.find((d) => d.date === day) ?? p.days[0];
  const picked = p.days.flatMap((d) => d.slots).find((s) => s.iso === start);
  const go = (fn: () => Promise<{ ok: boolean; error?: string }>) => run(async () => {
    setError("");
    const r = await fn();
    if (!r.ok) { setError(r.error ?? "Something went wrong. Please call us."); router.refresh(); return; }
    setMode("ask"); router.refresh(); window.scrollTo({ top: 0, behavior: "smooth" });
  });
  const call = <a href={`tel:${p.tel}`} className="mt-4 inline-block rounded-full border border-slate-300 bg-white px-4 py-2 font-medium text-slate-800">Call {p.phone}</a>;

  if (!p.open) return <Done icon="!" tone="violet" title="This appointment isn't on the schedule anymore" body="Please give us a call and we'll find a time that works.">{call}</Done>;
  if (mode === "ask" && p.answer === "rescheduled") return <Done icon="✓" tone="green" title="You're all set!" body={`Your appointment is now ${p.when}. We'll see you then.`} />;
  if (mode === "ask" && p.answer === "requested") return <Done icon="✓" tone="violet" title="Thanks, we got your request" body={`You asked for ${p.newWhen}. Our office will call you shortly to lock it in.`}>{call}</Done>;
  if (mode === "ask" && p.answer === "call_me") return <Done icon="📞" tone="violet" title="Thanks, we'll call you soon" body="Our office will call you to find a new time.">{call}</Done>;
  if (mode === "ask" && (p.answer === "confirmed" || p.status === "confirmed")) {
    return (
      <Done icon="✓" tone="green" title="You're confirmed!" body={`See you ${p.when}.`}>
        <button type="button" onClick={() => setMode("pick")} className="mt-4 text-sm font-medium text-violet-700 underline">Need a different time?</button>
      </Done>
    );
  }

  if (mode === "ask") {
    return (
      <div className="mt-6 space-y-3">
        <p className="text-center text-slate-700">Will this time still work for you?</p>
        <button type="button" disabled={pending} onClick={() => go(() => confirmAction(p.token))}
          className="w-full rounded-2xl bg-green-600 px-4 py-4 text-lg font-bold text-white shadow-sm active:bg-green-700 disabled:opacity-60">{pending ? "Confirming…" : "✓  Confirm"}</button>
        <button type="button" disabled={pending} onClick={() => setMode("pick")}
          className="w-full rounded-2xl border-2 border-slate-300 bg-white px-4 py-4 text-lg font-bold text-slate-800 active:bg-slate-50 disabled:opacity-60">Reschedule</button>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      </div>
    );
  }

  // Reschedule
  return (
    <div className="mt-6 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">Pick a new time</h2>
        <button type="button" onClick={() => { setMode("ask"); setError(""); }} className="text-sm font-medium text-violet-700">Back</button>
      </div>
      {p.canPick && p.days.length ? (
        <>
          <div className="-mx-5 flex snap-x gap-2 overflow-x-auto px-5 pb-1">
            {p.days.map((d) => {
              const x = dayParts(d.date), on = d.date === current?.date;
              return (
                <button key={d.date} type="button" onClick={() => { setDay(d.date); setStart(""); }} aria-pressed={on}
                  className={`flex w-16 shrink-0 snap-start flex-col items-center rounded-xl border py-2 ${on ? "border-transparent text-white" : "border-slate-300 bg-white text-slate-800"}`}
                  style={on ? { background: BRAND } : undefined}>
                  <span className="text-xs font-medium uppercase">{x.dow}</span>
                  <span className="text-xl font-bold leading-tight">{x.day}</span>
                  <span className="text-xs">{x.month}</span>
                </button>
              );
            })}
          </div>
          {current && <>
            <p className="text-sm text-slate-600">Open times on <b>{dayParts(current.date).long}</b> (Arizona time)</p>
            <div className="grid grid-cols-2 gap-2">
              {current.slots.map((s) => {
                const on = s.iso === start;
                return (
                  <button key={s.iso} type="button" onClick={() => setStart(s.iso)} aria-pressed={on}
                    className={`rounded-xl border px-3 py-3 text-base font-semibold ${on ? "border-transparent text-white" : "border-slate-300 bg-white text-slate-800"}`}
                    style={on ? { background: BRAND } : undefined}>{s.label}</button>
                );
              })}
            </div>
          </>}
          <label className="block text-sm font-medium text-slate-700">Anything we should know? (optional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className={`${box} mt-1`} /></label>
          <button type="button" disabled={!picked || pending} onClick={() => picked && go(() => rescheduleAction(p.token, picked.iso, note))}
            className="w-full rounded-2xl px-4 py-4 text-lg font-bold text-white shadow-sm disabled:opacity-50" style={{ background: BRAND }}>
            {pending ? "Saving…" : picked ? `Move to ${dayParts(current!.date).dow} ${picked.label}` : "Pick a time above"}</button>
        </>
      ) : (
        <p className="text-slate-700">Tell us what days and times work for you, and our office will call to set it up.</p>
      )}
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
        <p className="font-semibold text-slate-900">{p.canPick && p.days.length ? "None of these work?" : "Ask us to call you"}</p>
        {p.canPick && p.days.length ? <p className="text-sm text-slate-600">Tell us what works better and our office will call you.</p> : null}
        {!(p.canPick && p.days.length) && <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} placeholder="e.g. weekday evenings, or Saturday morning" className={`${box} mt-2`} />}
        <button type="button" disabled={pending} onClick={() => go(() => callMeAction(p.token, note))}
          className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-semibold text-slate-800 disabled:opacity-60">Please call me</button>
      </div>
    </div>
  );
}
