"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveProfileAction } from "@/lib/profile-actions";

const SIDE = 600;

/** Crops the middle square of a photo and makes it a 600×600 JPEG, so every profile photo is small and round-ready. */
async function squarePhoto(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = c.height = Math.min(SIDE, s);
  c.getContext("2d")!.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
  if (!blob) throw new Error("Couldn't read that photo.");
  return blob;
}

/**
 * Photo + title + bio that customers see in the "Meet your rep" text and email. Used in My account (your own)
 * and Settings > Users (Owner/Admin, anyone's).
 */
export function RepProfileForm(p: { userId: string; name: string; title: string; bio: string; photo: string | null; defaultTitle: string; bioMax: number; titleMax: number; self: boolean;
  /** First sign-in setup: photo and bio are both needed, and saving goes on into the app. */
  required?: { next: string } }) {
  const router = useRouter();
  const [preview, setPreview] = useState<string | null>(p.photo);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [remove, setRemove] = useState(false);
  const [bio, setBio] = useState(p.bio);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  const initials = p.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setMsg(null);
    try {
      const b = await squarePhoto(file);
      setBlob(b); setRemove(false);
      setPreview(URL.createObjectURL(b));
    } catch { setMsg({ ok: false, text: "Couldn't read that photo. Try a JPG or PNG." }); }
  };

  const missing = p.required ? [!preview && "a photo", !bio.trim() && "a short bio"].filter(Boolean) as string[] : [];
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (missing.length) { setMsg({ ok: false, text: `Add ${missing.join(" and ")} to continue.` }); return; }
    const f = new FormData(e.currentTarget);
    f.delete("file");
    if (blob) f.set("photo", new File([blob], "profile.jpg", { type: "image/jpeg" }));
    if (remove) f.set("removePhoto", "1");
    start(async () => {
      const r = await saveProfileAction(f);
      if ("error" in r) setMsg({ ok: false, text: r.error });
      else if (p.required) { setMsg({ ok: true, text: "Saved! Opening RyzeOS…" }); router.replace(p.required.next); router.refresh(); }
      else { setMsg({ ok: true, text: "Saved." }); setBlob(null); router.refresh(); }
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <input type="hidden" name="userId" value={p.userId} />
      <div className="flex items-center gap-4">
        {preview
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={preview} alt="" className="h-20 w-20 shrink-0 rounded-full object-cover ring-2 ring-violet-100" />
          : <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-violet-700 text-2xl font-bold text-white">{initials}</div>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => fileRef.current?.click()} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800">
            {preview ? "Change photo" : "Add photo"}</button>
          {preview && <button type="button" onClick={() => { setPreview(null); setBlob(null); setRemove(true); }} className="rounded-md px-2 py-1.5 text-sm text-slate-500 underline">Remove</button>}
          <input ref={fileRef} name="file" type="file" accept="image/jpeg,image/png,image/heic,image/heif,image/webp" className="hidden" data-shrunk="1"
            onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </div>
      <p className="text-xs text-slate-500">A friendly, well-lit photo of {p.self ? "your" : "their"} face works best. It&apos;s cropped to a circle.</p>
      <label className="block text-sm text-slate-700">Title
        <input name="title" defaultValue={p.title} maxLength={p.titleMax} placeholder={p.defaultTitle} className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" /></label>
      <label className="block text-sm text-slate-700">Short bio
        <textarea name="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={p.bioMax} rows={5}
          placeholder={p.self ? "e.g. I've been designing backyards in the East Valley for 6 years. I love turning a plain yard into a place families actually use. When I'm not at work you'll find me at my kids' soccer games." : "A few friendly sentences about them"}
          className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm" /></label>
      <p className="text-right text-xs text-slate-400">{bio.length}/{p.bioMax}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-60">{busy ? "Saving…" : p.required ? "Save and continue" : "Save profile"}</button>
        <a href={`/meet/${p.userId}`} target="_blank" rel="noreferrer" className="text-sm text-violet-700 hover:underline">See what customers see ›</a>
        {msg && <span className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</span>}
      </div>
    </form>
  );
}
