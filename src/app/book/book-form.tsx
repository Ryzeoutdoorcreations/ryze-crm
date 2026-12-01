"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AddressFields } from "@/components/address-fields";
import type { BookingResult, OpenDay } from "@/lib/booking";
import { bookOnlineAction } from "./actions";

const BRAND = "#6d28d9"; // Ryze purple
const box = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-violet-600 focus:outline-none focus:ring-2 focus:ring-violet-200";
const label = "block text-sm font-medium text-slate-700";

const dayParts = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00-07:00`);
  const f = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", ...o });
  return { dow: f({ weekday: "short" }), day: f({ day: "numeric" }), month: f({ month: "short" }), long: f({ weekday: "long", month: "long", day: "numeric" }) };
};
const timeLabel = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };

export function BookingForm(p: { days: OpenDay[]; enabled: boolean; services: string[]; lookup: boolean; ticket: string; src: string; sourceLabel: string; phone: string; tel: string; embed: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<BookingResult | null, FormData>(bookOnlineAction, null);
  const [day, setDay] = useState(p.days[0]?.date ?? "");
  const [start, setStart] = useState("");
  const current = p.days.find((d) => d.date === day) ?? p.days[0];
  const picked = p.days.flatMap((d) => d.slots.map((s) => ({ ...s, date: d.date }))).find((s) => s.iso === start);

  // A time that filled up while they typed: load fresh times and have them pick again.
  useEffect(() => { if (state && !state.ok && state.slotGone) { setStart(""); router.refresh(); } }, [state, router]);
  // In the website's iframe, tell the page how tall the form is so it never needs its own scroll bar.
  useEffect(() => {
    if (!p.embed || typeof ResizeObserver === "undefined") return;
    const send = () => window.parent?.postMessage({ type: "ryze-book-height", height: document.documentElement.scrollHeight }, "*");
    const ro = new ResizeObserver(send); ro.observe(document.body); send();
    return () => ro.disconnect();
  }, [p.embed]);
  useEffect(() => { if (state?.ok) window.scrollTo({ top: 0, behavior: "smooth" }); if (state?.ok && p.embed) window.parent?.postMessage({ type: "ryze-book-done" }, "*"); }, [state, p.embed]);

  if (state?.ok) {
    return (
      <div className="mt-6 rounded-2xl border border-green-200 bg-green-50 p-6 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-600 text-3xl text-white">✓</div>
        <h2 className="mt-3 text-xl font-bold text-slate-900">{state.existing ? "You already have an appointment" : "You're booked!"}</h2>
        {state.when && <p className="mt-1 text-lg text-slate-800">{state.when}</p>}
        <p className="mt-3 text-slate-600">{state.existing
          ? "We found an appointment already on the calendar for you, so we kept that one. Need a different time? Give us a call."
          : "We'll send you a confirmation by text and email. Your designer will reach out before the visit. Need to change the time? Just reply to our text or call us."}</p>
        <a href={`tel:${p.tel}`} className="mt-4 inline-block rounded-full border border-slate-300 bg-white px-4 py-2 font-medium text-slate-800">Call {p.phone}</a>
      </div>
    );
  }

  if (!p.enabled || !p.days.length) {
    return (
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="text-lg font-semibold text-slate-900">{p.enabled ? "No open times online right now" : "Online booking is closed right now"}</h2>
        <p className="mt-1 text-slate-600">Give us a call and we&apos;ll find a time that works for you.</p>
        <a href={`tel:${p.tel}`} className="mt-4 inline-block rounded-full px-5 py-2.5 font-semibold text-white" style={{ background: BRAND }}>Call {p.phone}</a>
      </div>
    );
  }

  return (
    <form action={action} className="mt-5 space-y-6">
      <input type="hidden" name="t" value={p.ticket} />
      <input type="hidden" name="src" value={p.src} />
      <input type="hidden" name="start" value={start} />
      {/* Bots fill in every box; people never see this one. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>Website<input name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-slate-900"><Step n={1} />Pick a day</h2>
        <div className="-mx-4 mt-3 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
          {p.days.map((d) => {
            const x = dayParts(d.date), on = d.date === current.date;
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
        <h2 className="mt-5 font-semibold text-slate-900"><Step n={2} />Pick a time <span className="font-normal text-slate-500">on {dayParts(current.date).long}</span></h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {current.slots.map((s) => {
            const on = s.iso === start;
            return (
              <button key={s.iso} type="button" onClick={() => setStart(s.iso)} aria-pressed={on}
                className={`rounded-xl border px-3 py-3 text-base font-semibold ${on ? "border-transparent text-white" : "border-slate-300 bg-white text-slate-800"}`}
                style={on ? { background: BRAND } : undefined}>{timeLabel(s.time)}</button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-slate-500">Arizona time. Only open times are shown.</p>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-slate-900"><Step n={3} />What are you interested in?</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {p.services.map((s) => (
            <label key={s} className="cursor-pointer">
              <input type="checkbox" name="service" value={s} className="peer sr-only" />
              <span className="inline-block rounded-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 peer-checked:border-violet-700 peer-checked:bg-violet-50 peer-checked:font-medium peer-checked:text-violet-800 peer-focus-visible:ring-2 peer-focus-visible:ring-violet-300">{s}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="font-semibold text-slate-900"><Step n={4} />Your details</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>First name<input name="firstName" required autoComplete="given-name" className={`${box} mt-1`} /></label>
          <label className={label}>Last name<input name="lastName" required autoComplete="family-name" className={`${box} mt-1`} /></label>
        </div>
        <label className={label}>Mobile phone<input name="phone" type="tel" required inputMode="tel" autoComplete="tel" placeholder="(480) 555-0123" className={`${box} mt-1`} /></label>
        <label className={label}>Email <span className="font-normal text-slate-400">(for your confirmation)</span><input name="email" type="email" autoComplete="email" className={`${box} mt-1`} /></label>
        <div className="space-y-3">
          <span className={label}>Address of the home we&apos;ll visit</span>
          <AddressFields lookup={p.lookup} endpoint="/api/public/address" extra={{ t: p.ticket }} inputClass={box} big />
        </div>
        <label className={label}>Anything we should know? <span className="font-normal text-slate-400">(optional)</span>
          <textarea name="notes" rows={3} placeholder="Gate code, HOA, ideas you have…" className={`${box} mt-1`} /></label>
      </section>

      {state && !state.ok && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-red-800">{state.error}</p>}

      <div className="sticky bottom-0 -mx-4 border-t border-slate-200 bg-white/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <button disabled={!start || pending} className="w-full rounded-xl px-4 py-4 text-lg font-semibold text-white shadow-sm disabled:opacity-50" style={{ background: BRAND }}>
          {pending ? "Booking…" : picked ? `Book ${dayParts(picked.date).dow}, ${dayParts(picked.date).month} ${dayParts(picked.date).day} at ${timeLabel(picked.time)}` : "Pick a time to book"}
        </button>
        <p className="mt-2 text-center text-xs text-slate-500">By booking you agree we can text and email you about your appointment. Reply STOP to stop texts.</p>
      </div>
    </form>
  );
}

function Step({ n }: { n: number }) {
  return <span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-white align-[1px]" style={{ background: BRAND }}>{n}</span>;
}
