"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, type ReqOption } from "@/components/photos/camera";
import { uploadMedia } from "@/components/job-photo-upload";

/**
 * On the Pick install date step: the rep adds the job site photos and the design screenshot right there.
 * The date can't be saved until there are enough photos and every "required to book" photo is in.
 * A design on the signed quote (drawing tool, 3D builders) goes with the job by itself, so it shows here as done (David, 2026-12-05).
 */
export function InstallPhotos({ customerId, have, need, requirements, missing, designs = [], big }: {
  customerId: string; have: number; need: number; requirements: ReqOption[]; missing: { id: string; name: string; help: string | null }[];
  designs?: { id: string; label: string; url: string }[]; big?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const enough = have >= need;
  const pad = big ? "px-5 py-3" : "px-4 py-2 text-sm";
  const upload = async (files: FileList | null, requirementId: string) => {
    if (!files?.length) return;
    setError(""); setStatus("Uploading…");
    const err = await uploadMedia([...files], { customerId, tag: "site_survey", requirementId });
    setStatus(""); setError(err); router.refresh();
  };
  const row = (ok: boolean) => `flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5 ${ok ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`;
  const dot = (ok: boolean, icon: string) => <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${ok ? "bg-green-600 text-white" : "bg-amber-400 text-slate-900"}`}>{ok ? "✓" : icon}</span>;

  return (
    <div className="space-y-2">
      {designs.length > 0 && (
        <div className={row(true)}>
          {dot(true, "🖼")}
          <span className="min-w-0 flex-1 text-sm"><b className="block text-slate-900">Design attached from the quote</b>
            <span className="text-slate-600">The crew and project manager see it on the work order. Nothing to upload.</span></span>
          <div className="flex w-full gap-2 overflow-x-auto pb-1">{designs.map((d) => (
            <a key={d.id} href={d.url} target="_blank" rel="noreferrer" className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={d.url} alt={d.label} loading="lazy" className={`${big ? "h-28" : "h-20"} w-auto max-w-[14rem] rounded-lg border border-green-200 bg-white object-contain`} />
              <span className="mt-0.5 block text-xs text-slate-600">{d.label}</span>
            </a>))}</div>
        </div>)}
      {missing.map((m) => (
        <div key={m.id} className={row(false)}>
          {dot(false, "🖼")}
          <span className="min-w-0 flex-1 text-sm"><b className="block text-slate-900">{m.name} needed</b>
            <span className="text-slate-600">{m.help ?? "Required before you can book the install."}</span></span>
          <label className={`cursor-pointer rounded-lg bg-violet-700 font-semibold text-white ${pad} ${status ? "opacity-60" : ""}`}>⬆ Upload
            <input type="file" accept="image/*" className="sr-only" data-shrunk="1" disabled={!!status} onChange={(e) => { upload(e.target.files, m.id); e.target.value = ""; }} /></label>
        </div>))}
      <div className={row(enough)}>
        {dot(enough, "📷")}
        <span className="min-w-0 flex-1 text-sm">
          <b className="block text-slate-900">Job site photos: {have} of {need}</b>
          <span className="text-slate-600">{enough ? "Photos are in. Add more any time on the customer's Photos tab." : `Take at least ${need - have} more before you can book the install.`}</span>
        </span>
        <button type="button" onClick={() => setOpen(true)} className={`rounded-lg font-semibold ${pad} ${enough ? "border border-slate-300 bg-white text-slate-800" : "bg-violet-700 text-white"}`}>
          📷 {enough ? "More photos" : "Take photos"}</button>
      </div>
      {status && <p className="text-sm text-slate-600">{status}</p>}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {open && <Camera target={{ customerId }} tags={[{ key: "site_survey", label: "Site survey" }, { key: "before", label: "Before" }, { key: "issue", label: "Issue" }]}
        requirements={requirements.filter((r) => !missing.some((m) => m.id === r.id))} start={{ tag: "site_survey" }}
        onClose={() => { setOpen(false); router.refresh(); }} />}
    </div>
  );
}
