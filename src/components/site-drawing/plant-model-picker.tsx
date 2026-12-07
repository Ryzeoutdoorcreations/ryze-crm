"use client";
/** Grid of plant looks with pictures of the 3D models (David 2026-12-06): the price book's Design tool and a plant on a drawing. */
import { PLANT_GROUPS, PLANT_MODELS, plantModel, plantThumb, type PlantModelKey } from "@/lib/plant-models";

export function PlantModelPicker({ value, auto, onPick, disabled, autoLabel = "Automatic" }: {
  value: PlantModelKey | null; auto: PlantModelKey; onPick: (k: PlantModelKey | null) => void; disabled?: boolean; autoLabel?: string;
}) {
  const tile = (on: boolean) => `flex min-w-0 flex-col items-center gap-0.5 rounded-xl p-1 text-center ${on ? "bg-emerald-50 ring-2 ring-emerald-600" : "bg-white ring-1 ring-slate-200 hover:ring-slate-400"} disabled:opacity-50`;
  return (
    <div className="space-y-2" data-testid="plant-picker">
      <button type="button" disabled={disabled} onClick={() => onPick(null)} aria-pressed={!value} className={`${tile(!value)} w-full flex-row gap-2 px-2 text-left`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={plantThumb(auto)} alt="" className="h-12 w-12 shrink-0 object-contain" />
        <span className="min-w-0 text-xs"><b className="block text-slate-900">{autoLabel}</b><span className="text-slate-500">{plantModel(auto).label}</span></span>
      </button>
      {PLANT_GROUPS.map((gr) => (
        <div key={gr}>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{gr}</p>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6">{PLANT_MODELS.filter((m) => m.group === gr).map((m) => (
            <button type="button" key={m.key} disabled={disabled} onClick={() => onPick(m.key)} aria-pressed={value === m.key} title={m.hint} className={tile(value === m.key)} data-testid={`plant-${m.key}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={plantThumb(m.key)} alt="" className="h-16 w-16 object-contain" loading="lazy" />
              <span className="text-[11px] font-semibold leading-tight text-slate-800">{m.label}</span>
            </button>))}</div>
        </div>))}
    </div>);
}
