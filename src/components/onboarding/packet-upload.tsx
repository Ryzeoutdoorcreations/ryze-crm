"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createPacket } from "@/app/(app)/settings/onboarding/actions";
import { readPdf } from "./read-pdf";

/** Upload a PDF: the browser reads its pages and boxes, then the packet opens in the editor (turned off until it's checked). */
export function PacketUpload({ roles }: { roles: { key: string; name: string }[] }) {
  const router = useRouter();
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get("pdf");
    if (!(file instanceof File) || !file.size) { setError("Pick the PDF."); return; }
    setBusy(true); setError(null); setStatus("Reading the PDF…");
    try {
      const r = await readPdf(await file.arrayBuffer(), (d, t) => setStatus(`Reading page ${d} of ${t}…`));
      setStatus("Uploading…");
      form.set("sizes", JSON.stringify(r.sizes));
      form.set("layout", JSON.stringify(r.layout));
      r.pages.forEach((b, i) => form.set(`page-${i + 1}`, new File([b], `page-${i + 1}.jpg`, { type: "image/jpeg" })));
      const res = await createPacket(form);
      if (!res.ok) { setError(res.error); setBusy(false); setStatus(null); return; }
      router.push(`/settings/onboarding/${res.id}?new=1`);
    } catch (err) {
      console.error(err);
      setError("Couldn't read that PDF. If it's password-protected, save an unlocked copy and try again.");
      setBusy(false); setStatus(null);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-medium text-slate-700">Name<input name="name" required placeholder="e.g. Brand Ambassador" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
      <fieldset>
        <legend className="text-sm font-medium text-slate-700">Who signs it</legend>
        <div className="mt-1 flex flex-wrap gap-2">{roles.filter((r) => r.key !== "owner").map((r) => (
          <label key={r.key} className="flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm text-slate-700 has-[:checked]:border-violet-500 has-[:checked]:bg-violet-50">
            <input type="checkbox" name="roleKeys" value={r.key} className="accent-violet-700" />{r.name}</label>))}</div>
      </fieldset>
      <label className="block text-sm font-medium text-slate-700">PDF<input name="pdf" type="file" accept="application/pdf,.pdf" required className="mt-1 block w-full text-sm" /></label>
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <button disabled={busy} className="rounded-xl bg-violet-700 px-5 py-2.5 font-medium text-white disabled:opacity-60">{busy ? status ?? "Working…" : "Upload and set up"}</button>
      <p className="text-xs text-slate-500">It starts turned off, so you can check the questions and preview it before anyone gets it.</p>
    </form>
  );
}
