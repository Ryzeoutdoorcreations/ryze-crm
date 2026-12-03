"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { savePacket } from "@/app/(app)/settings/onboarding/actions";
import { AUTO_LABELS, TYPE_LABELS, fieldId, isSensitive, type Auto, type Field, type FieldType, type Fill, type Layout, type Section } from "@/lib/onboarding-layout";

type Packet = { id: string; name: string; roleKeys: string[]; active: boolean; pageCount: number; pageSizes: [number, number][]; layout: Layout; v: number };

const inp = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const FILL_LABELS: Record<Fill, string> = { hire: "New hire answers", auto: "RyzeOS fills in", fixed: "Always the same text", blank: "Leave blank" };

/** The packet editor: steps (with the text shown on phones) and the questions in each, with a picture of where each answer lands. */
export function PacketEditor({ packet, roles }: { packet: Packet; roles: { key: string; name: string }[] }) {
  const router = useRouter();
  const [name, setName] = useState(packet.name);
  const [roleKeys, setRoleKeys] = useState(packet.roleKeys);
  const [active, setActive] = useState(packet.active);
  const [layout, setLayout] = useState<Layout>(packet.layout);
  const [open, setOpen] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const change = (l: Layout) => { setLayout(l); setDirty(true); setMsg(null); };
  const setField = (id: string, patch: Partial<Field>) => change({ ...layout, fields: layout.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  const setSection = (id: string, patch: Partial<Section>) => change({ ...layout, sections: layout.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const bySection = useMemo(() => {
    const m: Record<string, Field[]> = {};
    for (const f of layout.fields) (m[f.section] ??= []).push(f);
    return m;
  }, [layout.fields]);

  function merge(fromId: string, intoId: string) {
    const from = layout.fields.find((f) => f.id === fromId), into = layout.fields.find((f) => f.id === intoId);
    if (!from || !into) return;
    change({ ...layout, fields: layout.fields.filter((f) => f.id !== fromId).map((f) => (f.id === intoId ? { ...f, targets: [...f.targets, ...from.targets] } : f.showIf?.field === fromId ? { ...f, showIf: { ...f.showIf, field: intoId } } : f)) });
    setOpen(intoId);
  }
  function addSection() {
    const id = fieldId(`step ${layout.sections.length + 1}`, new Set(layout.sections.map((s) => s.id)));
    change({ ...layout, sections: [...layout.sections, { id, title: "New step", pages: [] }] });
  }
  function removeSection(id: string) {
    const i = layout.sections.findIndex((s) => s.id === id);
    const to = layout.sections[i - 1] ?? layout.sections[i + 1];
    if (!to) return;
    change({ sections: layout.sections.filter((s) => s.id !== id), fields: layout.fields.map((f) => (f.section === id ? { ...f, section: to.id } : f)) });
  }
  function moveSection(id: string, d: -1 | 1) {
    const i = layout.sections.findIndex((s) => s.id === id), j = i + d;
    if (j < 0 || j >= layout.sections.length) return;
    const s = [...layout.sections];
    [s[i], s[j]] = [s[j], s[i]];
    change({ ...layout, sections: s });
  }

  async function save() {
    setSaving(true);
    const f = new FormData();
    f.set("id", packet.id); f.set("name", name); f.set("active", active ? "1" : "0"); f.set("layout", JSON.stringify(layout));
    roleKeys.forEach((k) => f.append("roleKeys", k));
    const r = await savePacket(f).catch(() => ({ ok: false, error: "Couldn't reach RyzeOS. Try again." }));
    setSaving(false);
    setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error ?? "Couldn't save." });
    if (r.ok) { setDirty(false); router.refresh(); }
  }

  const hireAsks = layout.fields.filter((f) => f.fill === "hire" && f.type !== "signature" && f.type !== "initials");

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="block text-sm font-medium text-slate-700">Packet name<input value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} className={`${inp} mt-1`} /></label>
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">New logins with these roles get it</legend>
          <div className="mt-1 flex flex-wrap gap-2">{roles.map((r) => (
            <label key={r.key} className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${roleKeys.includes(r.key) ? "border-violet-500 bg-violet-50 text-violet-900" : "border-slate-200 text-slate-700"}`}>
              <input type="checkbox" checked={roleKeys.includes(r.key)} onChange={(e) => { setRoleKeys(e.target.checked ? [...roleKeys, r.key] : roleKeys.filter((k) => k !== r.key)); setDirty(true); }} className="accent-violet-700" />{r.name}</label>))}</div>
        </fieldset>
        <label className="flex items-center gap-3 text-sm text-slate-700"><input type="checkbox" checked={active} onChange={(e) => { setActive(e.target.checked); setDirty(true); }} className="h-5 w-5 accent-violet-700" />
          <span><b>On</b>: new logins with these roles must finish it before using RyzeOS</span></label>
      </section>

      {layout.sections.map((s, si) => (
        <section key={s.id} className="rounded-2xl border border-slate-200 bg-white">
          <div className="flex items-center gap-2 border-b border-slate-100 p-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-100 text-sm font-semibold text-violet-800">{si + 1}</span>
            <input value={s.title} onChange={(e) => setSection(s.id, { title: e.target.value })} aria-label="Step title" className="min-w-0 flex-1 rounded-lg border border-transparent px-2 py-1 font-semibold text-slate-900 hover:border-slate-200 focus:border-violet-400" />
            <button type="button" onClick={() => moveSection(s.id, -1)} disabled={si === 0} className="rounded px-2 text-slate-500 disabled:opacity-30" aria-label="Move up">↑</button>
            <button type="button" onClick={() => moveSection(s.id, 1)} disabled={si === layout.sections.length - 1} className="rounded px-2 text-slate-500 disabled:opacity-30" aria-label="Move down">↓</button>
          </div>
          <details className="border-b border-slate-100 px-3 py-2">
            <summary className="cursor-pointer text-sm text-violet-700">Pages, note and reading text</summary>
            <div className="space-y-2 py-2">
              <label className="block text-sm text-slate-700">Pages shown with this step (e.g. 4, 5)
                <input defaultValue={s.pages.join(", ")} onBlur={(e) => setSection(s.id, { pages: e.target.value.split(/[^0-9]+/).map(Number).filter((n) => n >= 1 && n <= packet.pageCount) })} className={`${inp} mt-1`} /></label>
              <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!!s.showPages} onChange={(e) => setSection(s.id, { showPages: e.target.checked })} className="accent-violet-700" />Show the page pictures open (instead of behind a link)</label>
              <label className="block text-sm text-slate-700">Note above the questions<textarea value={s.intro ?? ""} onChange={(e) => setSection(s.id, { intro: e.target.value })} rows={2} className={`${inp} mt-1`} /></label>
              <label className="block text-sm text-slate-700">Text to read on a phone <span className="text-slate-500">(## heading, - bullet, blank line = new paragraph; the signed copy is always the original PDF)</span>
                <textarea value={s.text ?? ""} onChange={(e) => setSection(s.id, { text: e.target.value })} rows={6} className={`${inp} mt-1 font-mono text-xs`} /></label>
              {layout.sections.length > 1 && <button type="button" onClick={() => removeSection(s.id)} className="text-sm text-red-700 underline">Remove this step (its questions move to the step before)</button>}
            </div>
          </details>
          <ul className="divide-y divide-slate-100">
            {(bySection[s.id] ?? []).map((f) => (
              <li key={f.id}>
                <button type="button" onClick={() => setOpen(open === f.id ? null : f.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-slate-900">{f.label}{f.required && f.fill === "hire" ? <span className="text-red-600"> *</span> : null}</span>
                    <span className="block truncate text-xs text-slate-500">{TYPE_LABELS[f.type]} · {f.fill === "auto" && f.auto ? AUTO_LABELS[f.auto] : f.fill === "fixed" ? `“${f.fixed ?? ""}”` : FILL_LABELS[f.fill]}{f.targets.length > 1 ? ` · fills ${f.targets.length} spots` : ""} · p.{[...new Set(f.targets.map((t) => t.page))].join(",")}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${f.fill === "hire" ? "bg-violet-100 text-violet-800" : "bg-slate-100 text-slate-600"}`}>{f.fill === "hire" ? (f.type === "signature" ? "Signs" : "Asks") : f.fill === "blank" ? "Blank" : "Auto"}</span>
                </button>
                {open === f.id && <FieldEditor f={f} packet={packet} sections={layout.sections} others={hireAsks.filter((x) => x.id !== f.id)} all={layout.fields.filter((x) => x.id !== f.id)} set={(p) => setField(f.id, p)} merge={(into) => merge(f.id, into)} />}
              </li>))}
            {!(bySection[s.id] ?? []).length && <li className="px-3 py-3 text-sm text-slate-500">Nothing to fill in. They read the pages and go on.</li>}
          </ul>
        </section>
      ))}
      <button type="button" onClick={addSection} className="rounded-xl border border-dashed border-slate-300 px-4 py-2 text-sm text-slate-700">+ Add a step</button>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 rounded-2xl border border-slate-200 bg-white/95 shadow-lg backdrop-blur">
        <div className="flex items-center gap-3 px-4 py-3">
          <span className={`min-w-0 flex-1 truncate text-sm ${msg ? (msg.ok ? "text-emerald-700" : "text-red-700") : "text-slate-500"}`}>{msg?.text ?? (dirty ? "Unsaved changes" : "All changes saved")}</span>
          <a href={`/onboarding?preview=${packet.id}`} className={`rounded-xl border border-slate-300 px-4 py-2.5 text-sm text-slate-700 ${dirty ? "pointer-events-none opacity-40" : ""}`} title={dirty ? "Save first" : undefined}>Preview</a>
          <button type="button" onClick={save} disabled={saving || !dirty} className="rounded-xl bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </div>
  );
}

function FieldEditor({ f, packet, sections, others, all, set, merge }: { f: Field; packet: Packet; sections: Section[]; others: Field[]; all: Field[]; set: (p: Partial<Field>) => void; merge: (into: string) => void }) {
  const pages = [...new Set(f.targets.map((t) => t.page))];
  return (
    <div className="space-y-3 bg-slate-50 px-3 py-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-slate-700">Question<input value={f.label} onChange={(e) => set({ label: e.target.value })} className={`${inp} mt-1`} /></label>
        <label className="block text-sm text-slate-700">Kind of answer
          <select value={f.type} onChange={(e) => { const type = e.target.value as FieldType; set({ type, ...(["ssn", "ein", "routing", "account"].includes(type) ? { sensitive: true } : {}) }); }} className={`${inp} mt-1`}>
            {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="block text-sm text-slate-700">Who fills it
          <select value={f.fill} onChange={(e) => set({ fill: e.target.value as Fill })} className={`${inp} mt-1`}>
            {Object.entries(FILL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {f.fill === "auto" && <label className="block text-sm text-slate-700">Fill in with
          <select value={f.auto ?? ""} onChange={(e) => set({ auto: (e.target.value || undefined) as Auto | undefined })} className={`${inp} mt-1`}><option value="">Pick…</option>
            {Object.entries(AUTO_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        {f.fill === "hire" && f.type !== "signature" && f.type !== "initials" && <label className="block text-sm text-slate-700">Start with (they can change it)
          <select value={f.auto ?? ""} onChange={(e) => set({ auto: (e.target.value || undefined) as Auto | undefined })} className={`${inp} mt-1`}><option value="">Nothing</option>
            {(["name", "firstName", "lastName", "email", "phone"] as Auto[]).map((k) => <option key={k} value={k}>{AUTO_LABELS[k]}</option>)}</select></label>}
        {f.fill === "fixed" && <label className="block text-sm text-slate-700 sm:col-span-2">Text <span className="text-slate-500">(can repeat answers, e.g. {"{street}, {city_state_zip}"})</span><input value={f.fixed ?? ""} onChange={(e) => set({ fixed: e.target.value })} className={`${inp} mt-1`} /></label>}
        {f.fill === "hire" && <label className="block text-sm text-slate-700 sm:col-span-2">Help text<input value={f.help ?? ""} onChange={(e) => set({ help: e.target.value || undefined })} className={`${inp} mt-1`} /></label>}
        {f.type === "choice" && <label className="block text-sm text-slate-700 sm:col-span-2">Choices, one per line<textarea value={(f.options ?? []).join("\n")} onChange={(e) => set({ options: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) })} rows={3} className={`${inp} mt-1`} /></label>}
      </div>
      {f.fill === "hire" && (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.required} onChange={(e) => set({ required: e.target.checked })} className="accent-violet-700" />Required</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={isSensitive(f)} disabled={["ssn", "ein", "routing", "account"].includes(f.type)} onChange={(e) => set({ sensitive: e.target.checked })} className="accent-violet-700" />Private (SSN, bank): not saved until they finish</label>
        </div>)}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm text-slate-700">Step
          <select value={f.section} onChange={(e) => set({ section: e.target.value })} className={`${inp} mt-1`}>{sections.map((s, i) => <option key={s.id} value={s.id}>{i + 1}. {s.title}</option>)}</select></label>
        {f.fill === "hire" && <label className="block text-sm text-slate-700">Only ask when
          <select value={f.showIf ? `${f.showIf.field}=${f.showIf.equals}` : ""} onChange={(e) => { const [field, ...rest] = e.target.value.split("="); set({ showIf: field ? { field, equals: rest.join("=") } : undefined }); }} className={`${inp} mt-1`}>
            <option value="">Always</option>
            {all.filter((x) => x.fill === "hire" && (x.type === "choice" || x.type === "check")).flatMap((x) => (x.type === "check" ? ["yes"] : x.options ?? []).map((o) => <option key={`${x.id}=${o}`} value={`${x.id}=${o}`}>{x.label} = {o}</option>))}
          </select></label>}
        {others.length > 0 && f.type !== "signature" && (
          <label className="block text-sm text-slate-700 sm:col-span-2">Same answer as… <span className="text-slate-500">(asks once, fills both spots)</span>
            <select value="" onChange={(e) => e.target.value && merge(e.target.value)} className={`${inp} mt-1`}><option value="">Pick a question to merge into…</option>
              {others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></label>)}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-slate-500">Where it goes on the PDF</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {pages.map((p) => {
            const [w, h] = packet.pageSizes[p - 1] ?? [612, 792];
            return (
              <div key={p} className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/onboarding/pages/${packet.id}/${p}?v=${packet.v}`} alt={`Page ${p}`} className="w-full" loading="lazy" />
                {f.targets.filter((t) => t.page === p).map((t, i) => (
                  <span key={i} className="absolute rounded-sm bg-amber-300/50 ring-2 ring-amber-500"
                    style={{ left: `${(t.rect[0] / w) * 100}%`, top: `${(1 - t.rect[3] / h) * 100}%`, width: `${Math.max(1.5, ((t.rect[2] - t.rect[0]) / w) * 100)}%`, height: `${Math.max(1.2, ((t.rect[3] - t.rect[1]) / h) * 100)}%` }} />))}
                <span className="absolute left-1 top-1 rounded bg-white/90 px-1.5 text-xs text-slate-600">p.{p}</span>
              </div>);
          })}
        </div>
      </div>
    </div>
  );
}
