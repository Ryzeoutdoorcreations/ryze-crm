import { BUILT_IN_QUOTES } from "@/lib/daily-quote";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { NextSteps } from "@/components/next-steps";
import { requirePriceBookAdmin } from "../price-book/actions";
import { BANNER_GRADIENT, proposalBanner } from "@/lib/proposal-banner";
import { deleteSlideAction, moveSlideAction, saveBannerAction, saveSlideAction, saveHomeQuotesAction, saveTimelineAction } from "./actions";

export const dynamic = "force-dynamic";
const input = "rounded-md border border-slate-300 px-2 py-1.5 text-sm";
const btn = "rounded-md bg-violet-700 px-3 py-1.5 text-sm font-medium text-white";
const slideImg = (x: { id: string; updatedAt: Date }) => `/api/public/slide/${x.id}?v=${x.updatedAt.getTime()}`;

function SlideForm({ x }: { x?: { id: string; title: string; body: string | null; imageMime: string | null; active: boolean; updatedAt: Date } }) {
  return (
    <form action={saveSlideAction} className="grid gap-3 sm:grid-cols-[1fr_16rem]">
      {x && <input type="hidden" name="id" value={x.id} />}
      <div className="space-y-2">
        <label className="block text-xs text-slate-600">Title<input name="title" required defaultValue={x?.title} placeholder="e.g. Why homeowners choose Ryze" className={`${input} block w-full`} /></label>
        <label className="block text-xs text-slate-600">Text (each line shows as its own point)
          <textarea name="body" rows={5} defaultValue={x?.body ?? ""} placeholder={"Licensed, bonded and insured (ROC #...)\n10-year workmanship warranty\n4.9 stars from 300+ Arizona homeowners"} className={`${input} block w-full`} /></label>
      </div>
      <div className="space-y-2 text-xs text-slate-600">
        {x?.imageMime && <img src={slideImg(x)} alt="" className="aspect-video w-full rounded-lg object-cover" />}
        <label className="block">{x?.imageMime ? "Replace photo" : "Photo (fills the slide)"}<input name="photo" type="file" accept="image/*" className="block w-full text-xs" /></label>
        {x?.imageMime && <label className="flex items-center gap-1"><input type="checkbox" name="removePhoto" /> remove photo</label>}
        {x && <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={x.active} /> show in presentations</label>}
        <button className={`${btn} w-full`}>{x ? "Save slide" : "Add slide"}</button>
      </div>
    </form>
  );
}

export default async function PresentationSettings({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; s?: string }> }) {
  await requirePriceBookAdmin();
  const sp = await searchParams;
  const [slides, timeline, homeQuotes, banner, bannerPos] = await Promise.all([
    db.presentationSlide.findMany({ orderBy: [{ order: "asc" }, { updatedAt: "asc" }], select: { id: true, title: true, body: true, imageMime: true, active: true, updatedAt: true } }),
    getSetting("proposal.timeline"), getSetting("home.quotes"), proposalBanner(), getSetting("proposal.bannerPosition"),
  ]);
  return (
    <div className="max-w-5xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Presentation</h1>
        <p className="text-sm text-slate-600">When a rep taps <b>▶ Present</b> on a quote, these slides play full screen first (swipe or use the arrows), then the customer&apos;s proposal opens. Use them for your story: who Ryze is, your warranty, reviews, and past projects. With no slides, Present goes straight to the proposal.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      {sp.error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{sp.error}</p>}

      <section className="space-y-2">
        <h2 className="font-semibold text-slate-900">Slides ({slides.length})</h2>
        {slides.map((x, i) => (
          <details key={x.id} id={`s-${x.id}`} open={sp.s === x.id} className="group rounded-xl border border-slate-200 bg-white">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <span className="w-5 text-sm text-slate-400">{i + 1}</span>
              {x.imageMime ? <img src={slideImg(x)} alt="" className="h-10 w-16 rounded object-cover" /> : <span className="h-10 w-16 rounded bg-slate-100" />}
              <span className={`flex-1 font-medium ${x.active ? "text-slate-900" : "text-slate-400"}`}>{x.title}{x.active ? "" : " (hidden)"}</span>
              <form action={moveSlideAction} className="flex gap-1"><input type="hidden" name="id" value={x.id} />
                <button name="dir" value="up" disabled={i === 0} className="rounded border border-slate-200 px-2 text-sm disabled:opacity-30" title="Move up">↑</button>
                <button name="dir" value="down" disabled={i === slides.length - 1} className="rounded border border-slate-200 px-2 text-sm disabled:opacity-30" title="Move down">↓</button></form>
            </summary>
            <div className="space-y-3 border-t border-slate-100 p-4">
              <SlideForm x={x} />
              <form action={deleteSlideAction}><input type="hidden" name="id" value={x.id} /><button className="text-xs text-red-700 underline">Delete slide</button></form>
            </div>
          </details>
        ))}
        <details open={!slides.length} className="rounded-xl border border-dashed border-slate-300 bg-white p-4">
          <summary className="cursor-pointer font-medium text-violet-700">+ Add a slide</summary>
          <div className="mt-3"><SlideForm /></div>
        </details>
      </section>

      <section id="banner" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Proposal banner</h2>
        <p className="text-sm text-slate-600">The picture across the top of every customer proposal, behind the Ryze logo. It&apos;s the same for every client. The job&apos;s own drawing shows further down, under &quot;Your project&quot;. With no photo, the Ryze color gradient shows. A wide photo works best (about 2000 × 700 pixels).</p>
        <div className="overflow-hidden rounded-2xl border border-slate-200">
          <div className={`relative h-36 sm:h-52 ${BANNER_GRADIENT}`}>
            {banner.url && <img src={banner.url} alt="" className={`absolute inset-0 h-full w-full object-cover ${banner.position}`} />}
            <img src="/ryze-logo.png" alt="" className="absolute left-3 top-3 h-16 w-16 rounded-xl bg-black object-contain shadow-lg ring-4 ring-white/90 sm:left-5 sm:top-5 sm:h-24 sm:w-24" />
          </div>
          <p className="bg-slate-50 px-3 py-1.5 text-xs text-slate-500">Preview · {banner.url ? "your photo" : "Ryze gradient (no photo yet)"}</p>
        </div>
        <form action={saveBannerAction} className="flex flex-wrap items-end gap-3 text-xs text-slate-600">
          <label className="block">{banner.url ? "Replace photo" : "Upload a photo"}<input name="photo" type="file" accept="image/*" className="block w-full text-xs" /></label>
          <label className="block">Keep in view when cropped
            <select name="position" defaultValue={bannerPos} className={`${input} block`}><option value="top">Top of the photo</option><option value="center">Middle of the photo</option><option value="bottom">Bottom of the photo</option></select></label>
          {banner.url && <label className="flex items-center gap-1 pb-2"><input type="checkbox" name="remove" /> remove photo (use the gradient)</label>}
          <button className={btn}>Save banner</button>
        </form>
      </section>

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">What happens next</h2>
        <p className="text-sm text-slate-600">Shown on every proposal and on the welcome screen after signing. One step per line: <code className="rounded bg-slate-100 px-1">Step | timing | details</code> (timing and details are optional).</p>
        <form action={saveTimelineAction} className="space-y-2">
          <textarea name="timeline" rows={7} defaultValue={timeline} className={`${input} block w-full font-mono text-xs`} />
          <button className={btn}>Save timeline</button>
        </form>
        <div className="rounded-xl bg-[#ecebe7] p-3"><NextSteps text={timeline} heading="Preview" /></div>
      </section>

      <section id="quotes" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">Quote of the day (RyzeOS home page)</h2>
        <p className="text-sm text-slate-600">A new one shows every day at midnight, going through the list. One per line: <code className="rounded bg-slate-100 px-1">quote | who said it</code>. Leave it empty to use the {BUILT_IN_QUOTES.length} built-in quotes, listed below.</p>
        <form action={saveHomeQuotesAction} className="space-y-2">
          <textarea name="quotes" rows={8} defaultValue={homeQuotes || BUILT_IN_QUOTES.map(([q, by]) => `${q} | ${by}`).join("\n")} className={`${input} block w-full font-mono text-xs`} />
          <button className={btn}>Save quotes</button>
        </form>
      </section>
    </div>
  );
}
