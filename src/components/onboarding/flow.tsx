"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { saveProgress, submitPaperwork } from "@/app/onboarding/actions";
import { checkAnswer, FILE_MAX_CHARS, isFile, isSensitive, isSign, parseText, shown, usDate, type Answers, type Field, type Layout, type Section } from "@/lib/onboarding-layout";

type Initial = { answers: Answers; signature: string | null; signedFields: Record<string, string>; step: number; consent: boolean };
type Packet = { id: string; name: string; layout: Layout; pageCount: number; pageSizes: [number, number][]; v: number };

const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200";

/**
 * The new teammate's paperwork, one step at a time: agree to sign electronically and draw a signature, then each
 * document (read it, answer its questions, tap to sign), then review and finish. Built for phones first.
 */
export function OnboardingFlow({ packet, firstName, initial, preview, logout }: { packet: Packet; firstName: string; initial: Initial; preview: boolean; logout: () => Promise<void> }) {
  const { sections, fields } = packet.layout;
  const last = sections.length + 1; // 0 = start, 1..n = sections, n+1 = review
  const [step, setStep] = useState(Math.min(initial.step, last));
  const [answers, setAnswers] = useState<Answers>(initial.answers);
  const [signature, setSignature] = useState<string | null>(initial.signature);
  const [signed, setSigned] = useState<Record<string, string>>(initial.signedFields);
  const [consent, setConsent] = useState(initial.consent);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [top, setTop] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const bySection = useMemo(() => {
    const m: Record<string, Field[]> = {};
    for (const f of fields) (m[f.section] ??= []).push(f);
    return m;
  }, [fields]);

  // Sensitive answers are never saved until the end; if they come back later, those boxes are empty again.
  const hasSensitive = fields.some(isSensitive);
  const askSsn = fields.some((f) => f.type === "ssn"), askEin = fields.some((f) => f.type === "ein"), askBank = fields.some((f) => f.type === "routing");

  useEffect(() => { window.scrollTo({ top: 0 }); }, [step]);

  const set = (id: string, v: string) => { setAnswers((a) => ({ ...a, [id]: v })); setErrors((e) => { const n = { ...e }; delete n[id]; return n; }); };
  const persist = (next: number) => { if (!preview) saveProgress({ answers, signature, signedFields: signed, step: next, consent }).catch(() => {}); };

  function stepProblems(s: number): Record<string, string> {
    if (s === 0) {
      const p: Record<string, string> = {};
      if (!consent) p._consent = "Tick the box to agree";
      if (!signature) p._signature = "Draw your signature";
      return p;
    }
    const sec = sections[s - 1];
    const p: Record<string, string> = {};
    for (const f of bySection[sec?.id] ?? []) {
      if (!shown(f, answers)) continue;
      const e = checkAnswer(f, answers[f.id], !!signed[f.id]);
      if (e) p[f.id] = e;
    }
    return p;
  }

  function go(next: number) {
    if (next > step) {
      const p = stepProblems(step);
      if (Object.keys(p).length) {
        setErrors(p);
        setTop("Fix the highlighted items to keep going.");
        requestAnimationFrame(() => document.querySelector("[data-error='1']")?.scrollIntoView({ behavior: "smooth", block: "center" }));
        return;
      }
    }
    setErrors({}); setTop(null);
    setStep(next);
    persist(next);
  }

  async function finish() {
    if (preview) { setTop("This is a preview, so nothing is saved or sent."); return; }
    for (let s = 0; s <= sections.length; s++) {
      const p = stepProblems(s);
      if (Object.keys(p).length) { setStep(s); setErrors(p); setTop("This step still needs something."); return; }
    }
    setBusy(true); setTop(null);
    const r = await submitPaperwork({ answers, signature, signedFields: signed, step, consent }).catch(() => ({ ok: false as const, error: "Couldn't reach RyzeOS. Check your connection and try again." }));
    setBusy(false);
    if (r.ok) setDone(r.id);
    else { setTop(r.error); if ("step" in r && typeof r.step === "number") setStep(r.step); }
  }

  if (done) return <Done id={done} name={packet.name} firstName={firstName} />;

  const sec: Section | null = step >= 1 && step <= sections.length ? sections[step - 1] : null;
  const pct = Math.round((step / last) * 100);

  return (
    <div className="min-h-screen bg-slate-50 pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium uppercase tracking-wide text-violet-700">{preview ? "Preview · " : ""}{packet.name}</p>
            <p className="truncate font-semibold text-slate-900">{step === 0 ? "Before you start" : sec ? sec.title : "Review and finish"}</p>
          </div>
          <span className="shrink-0 text-xs text-slate-500">Step {step + 1} of {last + 1}</span>
          {!preview && <form action={logout}><button className="shrink-0 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100">Sign out</button></form>}
        </div>
        <div className="h-1 bg-slate-100"><div className="h-1 bg-violet-600 transition-all" style={{ width: `${pct}%` }} /></div>
      </header>

      <main className="mx-auto max-w-2xl space-y-4 px-4 pt-4">
        {preview && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">Preview: this is what a new hire sees. Nothing you type is saved. <Link href="/settings/onboarding" className="font-medium underline">Back to Settings</Link></p>}
        {top && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{top}</p>}

        {step === 0 && (
          <Start firstName={firstName} name={packet.name} steps={sections} consent={consent} setConsent={(v) => { setConsent(v); setErrors((e) => ({ ...e, _consent: "" })); }}
            signature={signature} setSignature={(s) => { setSignature(s); if (!s) setSigned({}); setErrors((e) => ({ ...e, _signature: "" })); }} errors={errors} hasSensitive={hasSensitive} have={[askSsn && askEin ? "your Social Security number or business EIN" : askSsn ? "your Social Security number" : askEin ? "your business EIN" : "", askBank ? "your bank's routing and account numbers for direct deposit" : ""].filter(Boolean).join(" and ")} />
        )}

        {sec && (
          <SectionStep key={sec.id} packet={packet} section={sec} fields={bySection[sec.id] ?? []} answers={answers} set={set} errors={errors}
            signature={signature} signed={signed} sign={(id) => { setSigned((s) => ({ ...s, [id]: new Date().toISOString() })); setErrors((e) => { const n = { ...e }; delete n[id]; return n; }); }}
            unsign={(id) => setSigned((s) => { const n = { ...s }; delete n[id]; return n; })} goStart={() => setStep(0)} />
        )}

        {step === last && <Review sections={sections} bySection={bySection} answers={answers} signed={signed} jump={(s) => { setStep(s); setErrors({}); }} />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl gap-3 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {step > 0 && <button type="button" onClick={() => go(step - 1)} className="rounded-xl border border-slate-300 px-5 py-3 font-medium text-slate-700 active:bg-slate-100">Back</button>}
          {step < last
            ? <button type="button" onClick={() => go(step + 1)} className="flex-1 rounded-xl bg-violet-700 py-3 font-semibold text-white active:bg-violet-800">{step === 0 ? "Start" : "Next"}</button>
            : <button type="button" onClick={finish} disabled={busy} className="flex-1 rounded-xl bg-emerald-600 py-3 font-semibold text-white active:bg-emerald-700 disabled:opacity-60">{busy ? "Signing…" : "Finish and sign"}</button>}
        </div>
      </nav>
    </div>
  );
}

function Start({ firstName, name, steps, consent, setConsent, signature, setSignature, errors, hasSensitive, have }: {
  firstName: string; name: string; steps: Section[]; consent: boolean; setConsent: (v: boolean) => void;
  signature: string | null; setSignature: (s: string | null) => void; errors: Record<string, string>; hasSensitive: boolean; have: string;
}) {
  return (
    <>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h1 className="text-2xl font-bold text-slate-900">{hasSensitive ? `Welcome to Ryze, ${firstName}!` : `Hi ${firstName},`}</h1>
        <p className="mt-2 text-slate-600">{hasSensitive ? `Before RyzeOS opens up, fill out and sign your ${name} paperwork. It takes about 15 minutes, and you can stop and come back; your answers are saved as you go.`
          : `Please read and sign the ${name}. It takes a few minutes, and RyzeOS opens again as soon as you're done.`}</p>
        {hasSensitive && <p className="mt-3 rounded-xl bg-violet-50 px-3 py-2 text-sm text-violet-900">Have handy: {have || "your tax and bank details"}. For your safety those are only saved when you finish.</p>}
        <ol className="mt-4 space-y-1 text-sm text-slate-600">
          {steps.map((s, i) => <li key={s.id} className="flex gap-2"><span className="w-5 shrink-0 text-right text-slate-400">{i + 1}.</span>{s.title}</li>)}
        </ol>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" data-error={errors._consent ? "1" : undefined}>
        <h2 className="font-semibold text-slate-900">Sign electronically</h2>
        <label className={`mt-3 flex gap-3 rounded-xl border p-3 ${errors._consent ? "border-red-400 bg-red-50" : "border-slate-200"}`}>
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-violet-700" />
          <span className="text-sm text-slate-700">I agree to fill out and sign these documents electronically. My electronic signature is the same as signing by hand, and I can download a copy of everything I sign.</span>
        </label>
        {errors._consent && <p className="mt-1 text-sm text-red-700">{errors._consent}</p>}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" data-error={errors._signature ? "1" : undefined}>
        <h2 className="font-semibold text-slate-900">Your signature</h2>
        <p className="mt-1 text-sm text-slate-600">Draw it once with your finger. You&apos;ll tap &quot;Sign&quot; on each document to place it there.</p>
        <div className="mt-3"><SignaturePad value={signature} onChange={setSignature} error={!!errors._signature} /></div>
        {errors._signature && <p className="mt-1 text-sm text-red-700">{errors._signature}</p>}
      </section>
    </>
  );
}

function SectionStep({ packet, section, fields, answers, set, errors, signature, signed, sign, unsign, goStart }: {
  packet: Packet; section: Section; fields: Field[]; answers: Answers; set: (id: string, v: string) => void; errors: Record<string, string>;
  signature: string | null; signed: Record<string, string>; sign: (id: string) => void; unsign: (id: string) => void; goStart: () => void;
}) {
  const [pages, setPages] = useState(!!section.showPages || (!section.text && !fields.length));
  const signs = fields.filter(isSign), asks = fields.filter((f) => !isSign(f) && shown(f, answers));
  return (
    <>
      {section.intro && <p className="text-slate-600">{section.intro}</p>}
      {section.text && (
        <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-[15px] leading-relaxed text-slate-800 sm:p-6">
          {parseText(section.text).map((b, i) => b.kind === "h" ? <h3 key={i} className="pt-1 font-semibold text-slate-900">{b.text}</h3>
            : b.kind === "p" ? <p key={i}>{b.text}</p>
            : b.kind === "ul" ? <ul key={i} className="list-disc space-y-1 pl-5">{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul>
            : <div key={i} className="-mx-1 overflow-x-auto"><table className="w-full min-w-[22rem] text-sm"><tbody>{b.rows.map((r, j) => <tr key={j} className={j === 0 ? "bg-slate-100 font-medium" : "border-t border-slate-100"}>{r.map((c, k) => <td key={k} className="px-2 py-1.5">{c}</td>)}</tr>)}</tbody></table></div>)}
        </article>
      )}
      {section.pages.length > 0 && (
        <div>
          <button type="button" onClick={() => setPages(!pages)} className="text-sm font-medium text-violet-700">{pages ? "Hide" : "See"} the original {section.pages.length > 1 ? "pages" : "page"} ›</button>
          {pages && <div className="mt-2 space-y-3">{section.pages.map((p) => (
            <a key={p} href={`/api/onboarding/pages/${packet.id}/${p}?v=${packet.v}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/onboarding/pages/${packet.id}/${p}?v=${packet.v}`} alt={`Page ${p}`} loading="lazy" className="w-full bg-slate-50" style={{ aspectRatio: packet.pageSizes[p - 1] ? `${packet.pageSizes[p - 1][0]} / ${packet.pageSizes[p - 1][1]}` : undefined }} />
              <span className="block border-t border-slate-100 px-3 py-1.5 text-xs text-slate-500">Page {p} of {packet.pageCount} · tap to open full size</span>
            </a>))}</div>}
        </div>
      )}
      {asks.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          {asks.map((f) => <Question key={f.id} f={f} value={answers[f.id] ?? ""} set={(v) => set(f.id, v)} error={errors[f.id]} />)}
        </section>
      )}
      {signs.map((f) => (
        <section key={f.id} data-error={errors[f.id] ? "1" : undefined} className={`rounded-2xl border bg-white p-4 sm:p-6 ${errors[f.id] ? "border-red-400" : "border-slate-200"}`}>
          <p className="font-medium text-slate-900">{f.label.replace(/^Sign:\s*/, "")}</p>
          {f.help && <p className="mt-1 text-sm text-slate-600">{f.help}</p>}
          {signed[f.id] && signature ? (
            <div className="mt-3 flex items-end justify-between gap-3 border-b-2 border-slate-800 pb-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={signature} alt="Your signature" className="h-14 max-w-[70%] object-contain" />
              <span className="pb-1 text-right text-xs text-slate-500">Signed {new Date(signed[f.id]).toLocaleDateString("en-US")}<br /><button type="button" onClick={() => unsign(f.id)} className="text-violet-700 underline">Undo</button></span>
            </div>
          ) : signature ? (
            <button type="button" onClick={() => sign(f.id)} className="mt-3 w-full rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 py-4 font-semibold text-amber-900 active:bg-amber-100">✍️ Tap to sign</button>
          ) : (
            <button type="button" onClick={goStart} className="mt-3 w-full rounded-xl border border-slate-300 py-3 text-sm text-slate-700">Draw your signature first</button>
          )}
          <p className="mt-2 text-xs text-slate-500">By tapping Sign, I agree to this document.</p>
          {errors[f.id] && <p className="mt-1 text-sm text-red-700">{errors[f.id]}</p>}
        </section>
      ))}
    </>
  );
}

const AUTOCOMPLETE: Record<string, string> = { full_name: "name", email: "email", phone: "tel", dob: "bday", street: "street-address" };

function Question({ f, value, set, error }: { f: Field; value: string; set: (v: string) => void; error?: string }) {
  const id = `q-${f.id}`;
  const label = <label htmlFor={id} className="block font-medium text-slate-900">{f.label}{f.required && <span className="text-red-600"> *</span>}</label>;
  const help = f.help && <p className="mt-0.5 text-sm text-slate-500">{f.help}</p>;
  const err = error && <p className="mt-1 text-sm text-red-700">{error}</p>;
  const cls = `${input} mt-2 ${error ? "border-red-400 bg-red-50" : ""}`;
  let control: React.ReactNode;
  if (f.type === "choice" && f.options?.length) {
    const short = f.options.every((o) => o.length <= 3);
    control = (
      <div role="radiogroup" aria-labelledby={id} className={`mt-2 ${short ? "flex flex-wrap gap-2" : f.options.length <= 3 ? "grid grid-cols-1 gap-2 sm:grid-cols-3" : "grid gap-2"}`}>
        {f.options.map((o) => (
          <button key={o} type="button" role="radio" aria-checked={value === o} onClick={() => set(o)}
            className={`rounded-xl border px-4 py-3 text-left font-medium ${short ? "min-w-12 text-center" : ""} ${value === o ? "border-violet-600 bg-violet-600 text-white" : error ? "border-red-400 bg-red-50 text-slate-800" : "border-slate-300 bg-white text-slate-800 active:bg-slate-100"}`}>{o}</button>))}
      </div>);
  } else if (f.type === "check") {
    control = <label className="mt-2 flex items-center gap-3"><input id={id} type="checkbox" checked={/^yes$/i.test(value)} onChange={(e) => set(e.target.checked ? "yes" : "")} className="h-6 w-6 accent-violet-700" /><span className="text-slate-700">Yes</span></label>;
  } else if (isFile(f)) {
    control = <FileInput id={id} value={value} set={set} error={!!error} />;
  } else if (f.type === "long") {
    control = <textarea id={id} value={value} onChange={(e) => set(e.target.value)} rows={2} className={cls} />;
  } else {
    const numeric = ["ssn", "ein", "routing", "account", "number"].includes(f.type);
    control = <input id={id} value={value} onChange={(e) => set(e.target.value)} className={cls}
      type={f.type === "date" ? "date" : f.type === "email" ? "email" : f.type === "phone" ? "tel" : "text"}
      inputMode={numeric ? "numeric" : f.type === "phone" ? "tel" : f.type === "email" ? "email" : undefined}
      autoComplete={isSensitive(f) ? "off" : AUTOCOMPLETE[f.id] ?? (f.type === "email" ? "email" : f.type === "phone" ? "tel" : undefined)}
      placeholder={f.type === "ssn" ? "123-45-6789" : f.type === "ein" ? "12-3456789" : f.type === "routing" ? "9 digits" : undefined}
      maxLength={f.type === "ssn" ? 11 : f.type === "routing" ? 9 : f.type === "ein" ? 10 : undefined}
      spellCheck={!isSensitive(f)} />;
  }
  return <div data-error={error ? "1" : undefined}>{label}{help}{control}{err}</div>;
}

/** Take a photo or pick a photo/PDF. Photos are shrunk on the phone so they upload fast; PDFs must be under 2 MB. */
function FileInput({ id, value, set, error }: { id: string; value: string; set: (v: string) => void; error: boolean }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setMsg(null); setBusy(true);
    try {
      if (file.type === "application/pdf") {
        const url = await readAsDataUrl(file);
        if (url.length > FILE_MAX_CHARS) setMsg("That PDF is too big (2 MB max). Take a photo of it instead.");
        else set(url);
      } else {
        set(await shrinkPhoto(file));
      }
    } catch { setMsg("That file didn't work. Try a photo or a PDF."); }
    setBusy(false);
  }
  const isPdf = value.startsWith("data:application/pdf");
  return (
    <div className="mt-2">
      {value ? (
        <div className={`flex items-center gap-3 rounded-xl border p-2 ${error ? "border-red-400 bg-red-50" : "border-slate-300 bg-white"}`}>
          {isPdf ? <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-2xl">📄</span>
            // eslint-disable-next-line @next/next/no-img-element
            : <img src={value} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
          <span className="min-w-0 flex-1 text-sm text-slate-700">{isPdf ? "PDF added" : "Photo added"}<br /><span className="text-xs text-slate-500">It goes into your signed copy when you finish.</span></span>
          <button type="button" onClick={() => set("")} className="shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-red-700 active:bg-red-50">Remove</button>
        </div>
      ) : (
        <label htmlFor={id} className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed py-4 font-medium ${error ? "border-red-400 bg-red-50 text-red-800" : "border-slate-300 bg-white text-slate-700 active:bg-slate-50"}`}>
          {busy ? "Adding…" : "📷 Take a photo or choose a file"}
        </label>
      )}
      <input id={id} type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
      {msg && <p className="mt-1 text-sm text-red-700">{msg}</p>}
    </div>
  );
}

function readAsDataUrl(file: Blob) {
  return new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(r.error); r.readAsDataURL(file); });
}

/** Phone photos are 3-10 MB: redraw at most 1600 px on the long side as a JPEG. */
async function shrinkPhoto(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    let q = 0.82, out = c.toDataURL("image/jpeg", q);
    while (out.length > FILE_MAX_CHARS && q > 0.4) { q -= 0.15; out = c.toDataURL("image/jpeg", q); }
    return out;
  } finally { URL.revokeObjectURL(url); }
}

function Review({ sections, bySection, answers, signed, jump }: { sections: Section[]; bySection: Record<string, Field[]>; answers: Answers; signed: Record<string, string>; jump: (s: number) => void }) {
  const show = (f: Field) => {
    const v = (answers[f.id] ?? "").trim();
    if (!v) return "—";
    if (isFile(f)) return v.startsWith("data:application/pdf") ? "📄 PDF added" : "📷 Photo added";
    if (isSensitive(f)) return "•••• " + v.replace(/\D/g, "").slice(-4);
    return f.type === "date" ? usDate(v) : v;
  };
  return (
    <>
      <p className="text-slate-600">Check your answers. Tap a section to change it. When it all looks right, tap <b>Finish and sign</b>.</p>
      {sections.map((s, i) => {
        const fs = (bySection[s.id] ?? []).filter((f) => shown(f, answers));
        const signs = fs.filter(isSign), asks = fs.filter((f) => !isSign(f));
        const missing = fs.some((f) => checkAnswer(f, answers[f.id], !!signed[f.id]));
        return (
          <button key={s.id} type="button" onClick={() => jump(i + 1)} className="block w-full rounded-2xl border border-slate-200 bg-white p-4 text-left active:bg-slate-50">
            <span className="flex items-center justify-between gap-2"><span className="font-semibold text-slate-900">{s.title}</span>
              <span className={`shrink-0 text-xs font-medium ${missing ? "text-red-700" : "text-emerald-700"}`}>{missing ? "Needs attention" : signs.length ? "✓ Signed" : "✓ Done"}</span></span>
            {asks.length > 0 && <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">{asks.slice(0, 12).map((f) => <div key={f.id} className="min-w-0"><dt className="truncate text-slate-500">{f.label}</dt><dd className="truncate text-slate-900">{show(f)}</dd></div>)}</dl>}
          </button>);
      })}
    </>
  );
}

function Done({ id, name, firstName }: { id: string; name: string; firstName: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <p className="text-5xl">🎉</p>
        <h1 className="text-2xl font-bold text-slate-900">You&apos;re all set, {firstName}!</h1>
        <p className="text-slate-600">Your {name} paperwork is signed and sent to the owners. A copy is always in My account.</p>
        <a href={`/api/onboarding/signed/${id}`} target="_blank" rel="noreferrer" className="block rounded-xl border border-slate-300 py-3 font-medium text-slate-800">Open my signed copy (PDF)</a>
        {/* A full page load, so every screen picks up that the paperwork is done. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="block rounded-xl bg-violet-700 py-3 font-semibold text-white">Open RyzeOS</a>
      </div>
    </main>
  );
}

/** Draw with a finger or mouse. Keeps a PNG data URL of what was drawn, trimmed of empty space. */
function SignaturePad({ value, onChange, error }: { value: string | null; onChange: (v: string | null) => void; error?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false), drew = useRef(false), last = useRef<{ x: number; y: number } | null>(null);
  const [editing, setEditing] = useState(!value);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!, r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const ctx = () => { const x = ref.current!.getContext("2d")!; x.lineWidth = 4; x.lineCap = "round"; x.lineJoin = "round"; x.strokeStyle = "#0f172a"; return x; };
  const save = () => { if (drew.current) onChange(trimmed(ref.current!)); };
  if (!editing && value) return (
    <div>
      <div className="flex h-36 items-center justify-center rounded-xl border border-slate-300 bg-white sm:h-44">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={value} alt="Your signature" className="max-h-28 max-w-[90%] object-contain" />
      </div>
      <button type="button" className="mt-2 text-sm font-medium text-violet-700" onClick={() => { onChange(null); setEditing(true); }}>Redo signature</button>
    </div>);
  return (
    <div>
      <canvas ref={ref} width={1000} height={320} aria-label="Signature pad"
        className={`h-36 w-full touch-none rounded-xl border-2 border-dashed bg-white sm:h-44 ${error ? "border-red-400" : "border-slate-300"}`}
        onPointerDown={(e) => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const p = pos(e); last.current = p; const x = ctx(); x.beginPath(); x.arc(p.x, p.y, 1.5, 0, Math.PI * 2); x.fill(); }}
        onPointerMove={(e) => { if (!drawing.current || !last.current) return; const p = pos(e); const x = ctx(); x.beginPath(); x.moveTo(last.current.x, last.current.y); x.lineTo(p.x, p.y); x.stroke(); last.current = p; drew.current = true; }}
        onPointerUp={() => { drawing.current = false; last.current = null; save(); }}
        onPointerCancel={() => { drawing.current = false; last.current = null; }} />
      <div className="mt-2 flex items-center justify-between">
        <span className="text-xs text-slate-500">Sign in the box with your finger</span>
        <button type="button" className="text-sm text-slate-500 underline" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); drew.current = false; onChange(null); }}>Clear</button>
      </div>
    </div>
  );
}

/** Crops the drawing to its ink so it sits neatly on the forms. */
function trimmed(c: HTMLCanvasElement) {
  const x = c.getContext("2d")!, { width: w, height: h } = c, d = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 10) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) return c.toDataURL("image/png");
  const pad = 8, out = document.createElement("canvas");
  out.width = x1 - x0 + pad * 2; out.height = y1 - y0 + pad * 2;
  out.getContext("2d")!.drawImage(c, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}
