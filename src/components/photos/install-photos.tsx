"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, type ReqOption } from "@/components/photos/camera";

/** On the Pick install date step: the rep takes the job site photos right there. The date can't be saved until there are enough. */
export function InstallPhotos({ customerId, have, need, requirements, big }: { customerId: string; have: number; need: number; requirements: ReqOption[]; big?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ok = have >= need;
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl border px-3 py-2.5 ${ok ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`}>
      <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold ${ok ? "bg-green-600 text-white" : "bg-amber-400 text-slate-900"}`}>{ok ? "✓" : "📷"}</span>
      <span className="min-w-0 flex-1 text-sm">
        <b className="block text-slate-900">Job site photos: {have} of {need}</b>
        <span className="text-slate-600">{ok ? "Photos are in. Add more any time on the customer's Photos tab." : `Take at least ${need - have} more before you can book the install.`}</span>
      </span>
      <button type="button" onClick={() => setOpen(true)} className={`rounded-lg font-semibold ${big ? "px-5 py-3" : "px-4 py-2 text-sm"} ${ok ? "border border-slate-300 bg-white text-slate-800" : "bg-violet-700 text-white"}`}>
        📷 {ok ? "More photos" : "Take photos"}</button>
      {open && <Camera target={{ customerId }} tags={[{ key: "site_survey", label: "Site survey" }, { key: "before", label: "Before" }, { key: "issue", label: "Issue" }]}
        requirements={requirements} start={{ tag: "site_survey", requirementId: requirements[0]?.id ?? null }}
        onClose={() => { setOpen(false); router.refresh(); }} />}
    </div>
  );
}
