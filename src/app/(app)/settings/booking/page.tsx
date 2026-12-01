import Link from "next/link";
import { bookingConfig, openSlots, slotCapacity } from "@/lib/booking";
import { siteUrl } from "@/lib/email";
import { placesReady } from "@/lib/places";
import { CopyLink } from "@/components/copy-link";
import { requireMessagesAdmin } from "../customer-messages/actions";
import { saveBookingAction } from "./actions";

const input = "rounded-md border border-slate-300 px-2 py-1.5 text-base sm:text-sm bg-white";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const label12 = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const copyBtn = "rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white";

export default async function BookingSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireMessagesAdmin();
  const sp = await searchParams;
  const cfg = await bookingConfig();
  const [capacity, open] = await Promise.all([slotCapacity(cfg), openSlots(cfg)]);
  const base = `${siteUrl()}/book`;
  const websiteLink = `${base}?src=website`, googleLink = `${base}?src=google`;
  const button = `<a href="${websiteLink}" target="_blank" rel="noopener" style="display:inline-block;background:#6d28d9;color:#fff;font:600 18px/1.2 system-ui,sans-serif;padding:14px 26px;border-radius:12px;text-decoration:none">Book a free design consultation</a>`;
  const iframe = `<iframe id="ryze-book" src="${websiteLink}&embed=1" title="Book a free design consultation" style="width:100%;max-width:720px;height:1500px;border:0;display:block;margin:0 auto" loading="lazy"></iframe>
<script>window.addEventListener("message",function(e){if(e.origin!=="${new URL(siteUrl()).origin}")return;var f=document.getElementById("ryze-book");if(!f||!e.data)return;if(e.data.type==="ryze-book-height")f.style.height=e.data.height+"px";if(e.data.type==="ryze-book-done")f.scrollIntoView({behavior:"smooth"});});</script>`;
  const openCount = open.reduce((n, d) => n + d.slots.length, 0);

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Online booking</h1>
        <p className="text-sm text-slate-600">Customers pick an open time and book their own design appointment from Ryze&apos;s website or Google. It comes in just like a setter booking a lead:
          the customer and deal are added (or matched to who&apos;s already in RyzeOS), the appointment goes on the calendar with <b>no rep yet</b>, the &quot;Appointment booked&quot; text and email go out
          (<Link href="/settings/customer-messages" className="text-violet-700 underline">Customer messages</Link>), and setters, office staff and managers get a 🔔 notification.</p>
      </div>
      {sp.ok && <p className="rounded-md bg-green-50 border border-green-200 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">Your booking links</h2>
          <a href={base} target="_blank" rel="noopener" className="text-sm font-medium text-violet-700 underline">Open the booking page ↗</a>
        </div>
        <p className="text-sm text-slate-600">{cfg.enabled ? <>Right now customers can pick from <b>{openCount}</b> open time{openCount === 1 ? "" : "s"} over the next {cfg.daysAhead} days.</> : <b className="text-red-700">Online booking is turned off. The page tells customers to call.</b>}</p>
        <LinkRow title="For the website" note="Lead source: Website" link={websiteLink} />
        <LinkRow title="For Google Business Profile (the “Book” / appointment link)" note="Lead source: Google Business Profile" link={googleLink} />
        <details className="rounded-lg border border-slate-200">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-violet-800">Code for the website company: a “Book now” button</summary>
          <div className="space-y-2 border-t border-slate-100 px-3 py-3">
            <p className="text-xs text-slate-500">Opens the booking page in a new tab. They can paste it anywhere on the site.</p>
            <pre className="whitespace-pre-wrap break-all rounded-md bg-slate-50 p-2 text-xs text-slate-800">{button}</pre>
            <CopyLink text={button} label="Copy button code" className={copyBtn} />
          </div>
        </details>
        <details className="rounded-lg border border-slate-200">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-violet-800">Code for the website company: the booking form right on a page</summary>
          <div className="space-y-2 border-t border-slate-100 px-3 py-3">
            <p className="text-xs text-slate-500">Shows the whole booking form inside a page of the website (for example a &quot;Book now&quot; page). It grows to fit, so there&apos;s no extra scroll bar.</p>
            <pre className="whitespace-pre-wrap break-all rounded-md bg-slate-50 p-2 text-xs text-slate-800">{iframe}</pre>
            <CopyLink text={iframe} label="Copy form code" className={copyBtn} />
          </div>
        </details>
      </section>

      <form action={saveBookingAction} className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
        <h2 className="font-semibold text-slate-900">When customers can book</h2>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-800">
          <input type="checkbox" name="enabled" value="1" defaultChecked={cfg.enabled} className="h-5 w-5" /> Online booking is on
        </label>
        <fieldset>
          <legend className="text-xs text-slate-600">Days</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {DAYS.map((d, i) => (
              <label key={d} className="flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm">
                <input type="checkbox" name="days" value={i} defaultChecked={cfg.days.includes(i)} /> {d}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs text-slate-600">Appointment times customers can pick (one per line)
            <textarea name="times" rows={5} defaultValue={cfg.times.map(label12).join("\n")} className={`${input} mt-1 block w-full`} /></label>
          <div className="space-y-3">
            <label className="block text-xs text-slate-600">Appointments allowed at the same time
              <input name="perSlot" type="number" min={0} max={50} defaultValue={cfg.perSlot} className={`${input} mt-1 block w-28`} />
              <span className="mt-1 block text-slate-500">0 = one per active sales rep (right now {capacity}). Booked appointments from setters count too.</span></label>
            <label className="block text-xs text-slate-600">Appointment length
              <select name="minutes" defaultValue={cfg.minutes} className={`${input} mt-1 block`}>
                {[60, 90, 120].includes(cfg.minutes) ? null : <option value={cfg.minutes}>{cfg.minutes} min</option>}
                <option value="60">1 hr</option><option value="90">1.5 hr</option><option value="120">2 hr</option></select></label>
          </div>
          <label className="block text-xs text-slate-600">Earliest booking, hours from now
            <input name="minNoticeHours" type="number" min={0} max={336} defaultValue={cfg.minNoticeHours} className={`${input} mt-1 block w-28`} />
            <span className="mt-1 block text-slate-500">Gives you time to assign a rep the night before.</span></label>
          <label className="block text-xs text-slate-600">How far ahead customers can book (days)
            <input name="daysAhead" type="number" min={1} max={90} defaultValue={cfg.daysAhead} className={`${input} mt-1 block w-28`} /></label>
          <label className="block text-xs text-slate-600">Closed days (holidays), one date per line, like 2026-12-25
            <textarea name="closedDates" rows={3} defaultValue={cfg.closedDates.join("\n")} placeholder="2026-12-25" className={`${input} mt-1 block w-full`} /></label>
          <label className="block text-xs text-slate-600">“What are you interested in?” choices (one per line)
            <textarea name="services" rows={5} defaultValue={cfg.services.join("\n")} className={`${input} mt-1 block w-full`} /></label>
        </div>
        <p className="text-xs text-slate-500">Address suggestions while typing: <b className={placesReady() ? "text-green-700" : "text-slate-600"}>{placesReady() ? "on (Google)" : "off (needs GOOGLE_MAPS_API_KEY)"}</b>.
          Spam protection is built in: a hidden box bots fill in, a check that the form wasn&apos;t sent in under a few seconds, and limits on bookings per phone number and per network.</p>
        <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
      </form>
    </div>
  );
}

function LinkRow({ title, note, link }: { title: string; note: string; link: string }) {
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <p className="text-sm font-medium text-slate-800">{title}</p>
      <p className="text-xs text-slate-500">{note}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <code className="min-w-0 break-all rounded bg-slate-50 px-2 py-1 text-xs text-slate-800">{link}</code>
        <CopyLink text={link} label="Copy link" className={copyBtn} />
      </div>
    </div>
  );
}
