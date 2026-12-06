import type { ReactNode } from "react";
import { CONFIRM, embedUrl, type AcademyMedia } from "@/lib/academy";

/** **bold** inside a line. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <b key={i} className="font-semibold text-slate-900">{part.slice(2, -2)}</b> : part));
}

/** Lesson text: paragraphs, "- " bullets, **bold**, and "TO CONFIRM:" boxes (pending administrative approval). */
export function Rich({ text }: { text: string }) {
  const paras = text.replace(/\r/g, "").split(/\n\s*\n/).filter((p) => p.trim());
  return (
    <div className="space-y-2.5 text-[15px] leading-relaxed text-slate-700">
      {paras.map((p, i) => {
        const t = p.trim();
        if (t.startsWith(CONFIRM)) return (
          <div key={i} className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            <span className="mr-1.5 inline-block rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">Pending approval</span>
            {inline(t.slice(CONFIRM.length).trim())}
          </div>
        );
        const lines = t.split("\n");
        if (lines.every((l) => /^\s*-\s+/.test(l))) return <ul key={i} className="list-disc space-y-1 pl-5">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*-\s+/, ""))}</li>)}</ul>;
        if (lines.some((l) => /^\s*-\s+/.test(l))) {
          const head = lines.filter((l) => !/^\s*-\s+/.test(l)), items = lines.filter((l) => /^\s*-\s+/.test(l));
          return <div key={i}><p className="whitespace-pre-line">{inline(head.join("\n"))}</p><ul className="mt-1 list-disc space-y-1 pl-5">{items.map((l, j) => <li key={j}>{inline(l.replace(/^\s*-\s+/, ""))}</li>)}</ul></div>;
        }
        return <p key={i} className="whitespace-pre-line">{inline(t)}</p>;
      })}
    </div>
  );
}

/** Photos, videos, pictures and links on a lesson step. */
export function MediaList({ media }: { media: AcademyMedia[] }) {
  if (!media.length) return null;
  const pics = media.filter((m) => m.type === "photo" || (m.type === "image" && !m.wide));
  const rest = media.filter((m) => !pics.includes(m));
  return (
    <div className="mt-3 space-y-3">
      {pics.length > 0 && (
        <div className={`grid gap-2 ${pics.length === 1 ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3"}`}>
          {pics.map((m, i) => {
            const src = m.type === "photo" ? `/api/academy/media/${m.id}` : (m as { src: string }).src;
            return (
              <a key={i} href={src} target="_blank" rel="noreferrer" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={m.caption ?? ""} loading="lazy" className={`w-full rounded-xl border border-slate-200 bg-slate-50 object-cover ${pics.length === 1 ? "mx-auto max-h-[520px] w-auto max-w-full object-contain" : "aspect-[4/3]"}`} />
                {m.caption && <span className="mt-1 block text-center text-xs text-slate-500">{m.caption}</span>}
              </a>
            );
          })}
        </div>
      )}
      {rest.map((m, i) => {
        if (m.type === "image") return (
          <a key={i} href={m.src} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.src} alt={m.caption ?? ""} loading="lazy" className="w-full rounded-xl border border-slate-200 bg-slate-50" />
            {m.caption && <span className="mt-1 block text-center text-xs text-slate-500">{m.caption}</span>}
          </a>
        );
        if (m.type === "video") return (
          <figure key={i}>
            <video src={`/api/academy/media/${m.id}`} controls playsInline preload="metadata" className="w-full rounded-xl border border-slate-200 bg-black" />
            {m.caption && <figcaption className="mt-1 text-center text-xs text-slate-500">{m.caption}</figcaption>}
          </figure>
        );
        if (m.type === "link") {
          const e = embedUrl(m.url);
          if (e) return (
            <figure key={i}>
              <div className="relative w-full overflow-hidden rounded-xl border border-slate-200 bg-black pt-[56.25%]">
                <iframe src={e} title={m.caption ?? "Video"} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="absolute inset-0 h-full w-full" />
              </div>
              {m.caption && <figcaption className="mt-1 text-center text-xs text-slate-500">{m.caption}</figcaption>}
            </figure>
          );
          const internal = m.url.startsWith("/");
          return (
            <a key={i} href={m.url} {...(internal ? {} : { target: "_blank", rel: "noreferrer" })} className="flex items-center justify-between rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-800">
              <span>{internal ? "Open: " : "🔗 "}{m.caption || m.url}</span><span aria-hidden>›</span>
            </a>
          );
        }
        return null;
      })}
    </div>
  );
}
