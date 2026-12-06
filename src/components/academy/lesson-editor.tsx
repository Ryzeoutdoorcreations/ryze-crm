"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { CONFIRM, RYZE_STANDARD, toConfirm, type AcademyMedia, type AcademyResource, type AcademyStep, type Quiz } from "@/lib/academy";
import { saveLessonAction } from "@/app/(app)/academy/actions";
import { MediaList, Rich } from "./rich";
import { QuizEditor } from "./quiz-editor";
import { uploadChunked, uploadPhoto } from "./upload";

type Draft = { id: string; title: string; emoji: string; summary: string; minutes: number; moduleId: string; approval: string; steps: AcademyStep[]; resources: AcademyResource[]; quiz: Quiz | null };
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-[15px]";

/** Owner/Admin lesson editor: details, steps with photos / videos / links, downloads, quiz and approval. */
export function LessonEditor({ initial, modules, courseId }: { initial: Draft; modules: { id: string; title: string }[]; courseId: string }) {
  const [d, setD] = useState<Draft>(initial);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const [uploading, setUploading] = useState<string>("");
  const [preview, setPreview] = useState<number | null>(null);
  const router = useRouter();
  const set = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); setDirty(true); setMsg(null); };
  const setStep = (i: number, p: Partial<AcademyStep>) => set({ steps: d.steps.map((s, k) => (k === i ? { ...s, ...p } : s)) });
  const moveStep = (i: number, dir: number) => { const n = [...d.steps]; const j = i + dir; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; set({ steps: n }); };
  const pending = toConfirm(d.steps);

  const save = (approve?: boolean) => start(async () => {
    const r = await saveLessonAction({ ...d, approval: approve === undefined ? d.approval : approve ? "approved" : "pending" });
    if ("error" in r) setMsg({ ok: false, text: r.error ?? "Couldn't save." });
    else { if (approve !== undefined) setD((x) => ({ ...x, approval: approve ? "approved" : "pending" })); setDirty(false); setMsg({ ok: true, text: approve ? "Saved and approved." : "Saved." }); router.refresh(); }
  });

  async function addFiles(i: number, files: FileList | null, kind: "photo" | "video") {
    if (!files?.length) return;
    const added: AcademyMedia[] = [];
    try {
      for (const f of Array.from(files)) {
        setUploading(kind === "photo" ? `Uploading ${f.name}…` : `Uploading ${f.name}… 0%`);
        const id = kind === "photo" ? await uploadPhoto(f) : await uploadChunked(f, "video", (p) => setUploading(`Uploading ${f.name}… ${Math.round(p * 100)}%`));
        added.push({ type: kind, id });
      }
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Upload failed." }); }
    setUploading("");
    if (added.length) setD((x) => { setDirty(true); return { ...x, steps: x.steps.map((s, k) => (k === i ? { ...s, media: [...(s.media ?? []), ...added] } : s)) }; });
  }
  async function addResource(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    try {
      setUploading(`Uploading ${f.name}… 0%`);
      const id = await uploadChunked(f, "file", (p) => setUploading(`Uploading ${f.name}… ${Math.round(p * 100)}%`));
      set({ resources: [...d.resources, { name: f.name, mediaId: id }] });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "Upload failed." }); }
    setUploading("");
  }

  return (
    <div className="space-y-4 pb-28">
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-[4rem_1fr] gap-2">
          <input value={d.emoji} onChange={(e) => set({ emoji: e.target.value })} aria-label="Emoji" className={`${field} text-center`} />
          <input value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="Lesson title" className={`${field} font-semibold`} />
        </div>
        <input value={d.summary} onChange={(e) => set({ summary: e.target.value })} placeholder="One line under the title" className={field} />
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label>Minutes<input type="number" min={1} max={120} value={d.minutes} onChange={(e) => set({ minutes: Number(e.target.value) })} className={field} /></label>
          <label>Module<select value={d.moduleId} onChange={(e) => set({ moduleId: e.target.value })} className={field}>{modules.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
        </div>
      </section>

      <div className={`rounded-2xl border p-3 text-sm ${d.approval === "approved" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
        {d.approval === "approved" ? "✓ Approved: learners and Onyx treat this lesson as company-approved." : <>Pending approval{pending ? `: ${pending} amber note${pending === 1 ? "" : "s"} still to fill in` : ""}. Approve it once everything is right.</>}
      </div>

      <details className="rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-600">
        <summary className="cursor-pointer font-semibold text-slate-800">How to write a step</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Blank line = new paragraph. Start lines with <b>- </b> for bullets. Wrap words in <b>**two stars**</b> for bold.</li>
          <li>A paragraph starting <b>{RYZE_STANDARD}</b> shows as the purple &quot;The Ryze Standard&quot; box (our approved procedure).</li>
          <li>Lines like <b>| Turf | Pile | Weight |</b> make a comparison table (first row = headings). <b>### Title</b> makes a small heading.</li>
          <li>A paragraph starting <b>{CONFIRM}</b> shows as an amber &quot;Pending approval&quot; box. Replace it with the real answer when you know it.</li>
          <li>Add photos or videos from your phone, or paste a YouTube, Vimeo or Loom link to show the video in the lesson.</li>
        </ul>
      </details>

      {d.steps.map((s, i) => (
        <section key={i} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-violet-100 text-sm font-bold text-violet-800">{i + 1}</span>
            <span className="flex gap-1 text-sm">
              <button type="button" onClick={() => setPreview(preview === i ? null : i)} className="rounded-lg px-2 py-1.5 font-medium text-violet-700">{preview === i ? "Edit" : "Preview"}</button>
              <button type="button" onClick={() => moveStep(i, -1)} disabled={i === 0} className="rounded-lg border border-slate-200 px-2.5 py-1.5 disabled:opacity-30" aria-label="Move step up">↑</button>
              <button type="button" onClick={() => moveStep(i, 1)} disabled={i === d.steps.length - 1} className="rounded-lg border border-slate-200 px-2.5 py-1.5 disabled:opacity-30" aria-label="Move step down">↓</button>
              <button type="button" onClick={() => set({ steps: d.steps.filter((_, k) => k !== i) })} className="rounded-lg px-2 py-1.5 text-rose-700">Delete</button>
            </span>
          </div>
          {preview === i ? (
            <div className="rounded-xl bg-slate-50 p-3">{s.title && <h3 className="mb-2 font-semibold text-slate-900">{s.title}</h3>}<Rich text={s.body} />{s.media && <MediaList media={s.media} />}</div>
          ) : <>
            <input value={s.title} onChange={(e) => setStep(i, { title: e.target.value })} placeholder="Step title" className={`${field} font-medium`} />
            <textarea value={s.body} onChange={(e) => setStep(i, { body: e.target.value })} rows={Math.min(16, Math.max(4, s.body.split("\n").length + 1))} placeholder="What to know or do" className={field} />
            <button type="button" onClick={() => setStep(i, { body: `${s.body.trim()}${s.body.trim() ? "\n\n" : ""}${CONFIRM} ` })} className="text-xs font-semibold text-amber-700">+ Add a &quot;pending approval&quot; note</button>
            <button type="button" onClick={() => setStep(i, { body: `${s.body.trim()}${s.body.trim() ? "\n\n" : ""}${RYZE_STANDARD} ` })} className="ml-3 text-xs font-semibold text-violet-700">+ Add a Ryze Standard box</button>
            {!!s.media?.length && (
              <ul className="space-y-1.5">
                {s.media.map((m, k) => (
                  <li key={k} className="flex items-center gap-2 rounded-xl bg-slate-50 p-2 text-sm">
                    {m.type === "photo" || m.type === "image"
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={m.type === "image" ? m.src : `/api/academy/media/${m.id}?thumb=1`} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                      : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-slate-200 text-xl">{m.type === "video" ? "🎬" : "🔗"}</span>}
                    <input value={m.caption ?? ""} onChange={(e) => setStep(i, { media: s.media!.map((x, j) => (j === k ? { ...x, caption: e.target.value } : x)) })}
                      placeholder={m.type === "link" ? m.url : "Caption (optional)"} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5" />
                    <button type="button" onClick={() => setStep(i, { media: s.media!.filter((_, j) => j !== k) })} className="shrink-0 px-1 text-slate-400" aria-label="Remove">✕</button>
                  </li>
                ))}
              </ul>
            )}
            <MediaButtons onPhotos={(f) => addFiles(i, f, "photo")} onVideo={(f) => addFiles(i, f, "video")}
              onLink={(url) => setStep(i, { media: [...(s.media ?? []), { type: "link", url }] })} />
          </>}
        </section>
      ))}
      <button type="button" onClick={() => set({ steps: [...d.steps, { title: "", body: "" }] })} className="w-full rounded-2xl border-2 border-dashed border-violet-300 py-3 font-semibold text-violet-800">+ Add a step</button>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">📎 Downloads</h2>
        <p className="text-sm text-slate-500">PDFs, spec sheets, checklists or any file people should keep.</p>
        <ul className="mt-2 space-y-1.5">
          {d.resources.map((r, k) => (
            <li key={k} className="flex items-center gap-2">
              <input value={r.name} onChange={(e) => set({ resources: d.resources.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-2 text-sm" />
              <button type="button" onClick={() => set({ resources: d.resources.filter((_, j) => j !== k) })} className="px-1 text-slate-400" aria-label="Remove">✕</button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <label className="flex-1 cursor-pointer rounded-xl border border-slate-300 py-2.5 text-center text-sm font-semibold text-slate-800">⬆️ Upload a file<input type="file" className="hidden" onChange={(e) => { addResource(e.target.files); e.target.value = ""; }} /></label>
          <button type="button" onClick={() => { const url = prompt("Link to the file (https://…)"); if (url && /^https:\/\//.test(url.trim())) set({ resources: [...d.resources, { name: url.trim(), url: url.trim() }] }); }}
            className="flex-1 rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-800">🔗 Add a link</button>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">📝 Quiz</h2>
        <p className="text-sm text-slate-500">Optional. With a quiz, the lesson counts as done when they pass it.</p>
        <QuizEditor initial={d.quiz} onChange={(q) => set({ quiz: q })} />
      </section>

      <div className="fixed inset-x-0 bottom-[calc(3.6rem+env(safe-area-inset-bottom))] z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
          {uploading ? <span className="flex-1 text-sm text-violet-700">{uploading}</span>
            : msg ? <span className={`flex-1 text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.text}</span>
            : <span className="flex-1 text-sm text-slate-500">{dirty ? "Unsaved changes" : "All saved"}</span>}
          <Link href={`/academy/lesson/${d.id}`} className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700">View</Link>
          {d.approval === "approved"
            ? <button type="button" disabled={busy || !!uploading} onClick={() => save(false)} className="rounded-xl border border-amber-300 px-3 py-2.5 text-sm font-semibold text-amber-800 disabled:opacity-50">Unapprove</button>
            : <button type="button" disabled={busy || !!uploading} onClick={() => save(true)} className="rounded-xl bg-emerald-600 px-3 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Save &amp; approve</button>}
          <button type="button" disabled={busy || !!uploading} onClick={() => save()} className="rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
      <p className="text-center text-xs text-slate-400">Course: <Link href={`/academy/manage/course/${courseId}`} className="underline">back to the course</Link></p>
    </div>
  );
}

function MediaButtons({ onPhotos, onVideo, onLink }: { onPhotos: (f: FileList | null) => void; onVideo: (f: FileList | null) => void; onLink: (url: string) => void }) {
  const [link, setLink] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2 text-sm font-semibold text-slate-700">
        <label className="cursor-pointer rounded-xl border border-slate-300 py-2.5 text-center">📷 Photos<input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onPhotos(e.target.files); e.target.value = ""; }} /></label>
        <label className="cursor-pointer rounded-xl border border-slate-300 py-2.5 text-center">🎬 Video<input type="file" accept="video/*" className="hidden" onChange={(e) => { onVideo(e.target.files); e.target.value = ""; }} /></label>
        <button type="button" onClick={() => { setLink(!link); setTimeout(() => ref.current?.focus(), 0); }} className="rounded-xl border border-slate-300 py-2.5">🔗 Link</button>
      </div>
      {link && (
        <div className="flex gap-2">
          <input ref={ref} placeholder="YouTube, Vimeo, Loom or any https:// link" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const v = e.currentTarget.value.trim(); if (/^https:\/\//.test(v)) { onLink(v); setLink(false); } } }} />
          <button type="button" onClick={() => { const v = ref.current?.value.trim() ?? ""; if (/^https:\/\//.test(v)) { onLink(v); setLink(false); } }} className="rounded-xl bg-slate-900 px-3 text-sm font-semibold text-white">Add</button>
        </div>
      )}
    </div>
  );
}
