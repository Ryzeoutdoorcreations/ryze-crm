"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LineSelectionView } from "@/lib/selections";
import { PrintButton } from "@/components/print-button";

/**
 * The customer's interactive proposal: sections of item cards with photos, material choices that change the price,
 * upgrades, a project summary (printable as PDF) and a pinned total. Used for the emailed link and for Present mode.
 */
export type ProposalLine = { id: string; name: string; description: string | null; amount: number; qty: number; unit: string; unitPrice: number; qtyNote?: string | null;
  isOptional: boolean; choiceGroup: string | null; section: string | null; imageUrl: string | null; selections: LineSelectionView[] };
export type ProposalOption = { id: string; name: string; imageUrl: string | null; lines: ProposalLine[] };
type Props = {
  token: string; options: ProposalOption[]; discount: number; showLinePrices: boolean;
  monthlyFactor: number | null; locked: boolean; approvedOptionId: string | null; present: boolean;
  respond: (f: FormData) => Promise<void>;
  onSelect?: (token: string, lineItemId: string, groupId: string, optionId: string) => Promise<void>;
  downPercent?: number;
  incentive?: { amount: number; label: string; endsAt: string } | null;
  yardUrl?: string | null;
  /** The 3D pergola design of each option that has one, by option id (each option has its own, David 2026-12-15). */
  pergola?: Record<string, React.ReactNode>;
  /** The 3D BBQ island / fire pit design of each option that has one, by option id. */
  bbq?: Record<string, React.ReactNode>;
  nextSteps?: React.ReactNode;
  /** The contract terms and deposit rules, shown at the signature: signing the proposal signs the contract too. */
  terms?: React.ReactNode;
  /** The full contract terms, shown as a collapsible section on the proposal itself. */
  termsText?: string | null;
};

const money = (n: number, cents = true) => n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
// Every line shows how many the customer gets: "650 sq ft", or "Qty 3" for items counted one by one.
const qtyText = (l: ProposalLine) => ({ per: `${money(l.unitPrice)} / ${l.unit || "each"}`, qty: l.qtyNote ? l.qtyNote : l.unit ? `${l.qty.toLocaleString("en-US")} ${l.unit}` : `Qty ${l.qty.toLocaleString("en-US")}` });

type Block = { kind: "line"; line: ProposalLine } | { kind: "group"; name: string; lines: ProposalLine[] };
type Section = { name: string; blocks: Block[] };

/** Sections in order of first appearance; a choice group is one block in its first line's section; add-ons go last. */
const isAdjustment = (l: ProposalLine) => !l.choiceGroup && !l.isOptional && (l.amount < 0 || /\b(tax|tpt)\b/i.test(l.name));

function build(opt: ProposalOption): { sections: Section[]; addOns: ProposalLine[]; adjustments: ProposalLine[] } {
  const sections: Section[] = [], addOns: ProposalLine[] = [], adjustments = opt.lines.filter(isAdjustment);
  const sec = (n: string | null) => { const name = n?.trim() || opt.name; let s = sections.find((x) => x.name === name); if (!s) sections.push(s = { name, blocks: [] }); return s; };
  for (const l of opt.lines) {
    if (isAdjustment(l)) continue;
    if (l.choiceGroup) {
      const s = sec(l.section);
      const g = s.blocks.find((b): b is Extract<Block, { kind: "group" }> => b.kind === "group" && b.name === l.choiceGroup);
      if (g) g.lines.push(l); else if (!sections.some((x) => x.blocks.some((b) => b.kind === "group" && b.name === l.choiceGroup))) s.blocks.push({ kind: "group", name: l.choiceGroup, lines: [l] });
      else sections.flatMap((x) => x.blocks).forEach((b) => { if (b.kind === "group" && b.name === l.choiceGroup) b.lines.push(l); });
    } else if (l.isOptional) addOns.push(l);
    else sec(l.section).blocks.push({ kind: "line", line: l });
  }
  return { sections: sections.filter((s) => s.blocks.length), addOns, adjustments };
}

export function QuoteProposal({ token, options: baseOptions, discount, showLinePrices, monthlyFactor, locked, approvedOptionId, present, respond, onSelect, downPercent = 0, incentive = null, yardUrl = null, pergola, bbq, nextSteps, terms, termsText = null }: Props) {
  const [optId, setOptId] = useState(approvedOptionId ?? baseOptions[0]?.id);
  // Color/material picks: key "lineId|groupId" -> option id. Price differences are applied on top of what the server already added.
  const [sel, setSel] = useState<Record<string, string>>({});
  const options = useMemo(() => baseOptions.map((o) => ({ ...o, lines: o.lines.map((l) => {
    if (!l.selections.length) return l;
    const selections = l.selections.map((s) => ({ ...s, pickedId: sel[`${l.id}|${s.groupId}`] ?? s.pickedId }));
    const delta = selections.reduce((a, s) => a + (s.options.find((x) => x.id === s.pickedId)?.unitDiff ?? 0) - s.applied, 0);
    return delta ? { ...l, selections, unitPrice: l.unitPrice + delta, amount: Math.round((l.amount + delta * l.qty) * 100) / 100 } : { ...l, selections };
  }) })), [baseOptions, sel]);
  const choose = (lineId: string, groupId: string, optionId: string) => {
    if (locked) return;
    setSel((s) => ({ ...s, [`${lineId}|${groupId}`]: optionId }));
    onSelect?.(token, lineId, groupId, optionId).catch(() => null);
  };
  const opt = options.find((o) => o.id === optId) ?? options[0];
  const { sections, addOns, adjustments } = useMemo(() => build(opt), [opt]);
  const groups = sections.flatMap((s) => s.blocks).filter((b): b is Extract<Block, { kind: "group" }> => b.kind === "group");
  const defaults = Object.fromEntries(groups.map((g) => [g.name, (g.lines.find((l) => !l.isOptional) ?? g.lines[0]).id]));
  const [picks, setPicks] = useState<Record<string, Record<string, string>>>({});
  const chosen: Record<string, string> = { ...defaults, ...(picks[opt.id] ?? {}) };
  const [added, setAdded] = useState<Record<string, boolean>>({});
  // Sections start collapsed (David, 2026-11-28: a cleaner first look); tap one to open it.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [step, setStep] = useState<"view" | "sign" | "changes">("view");
  const [name, setName] = useState("");
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);

  const pickedLine = (g: { name: string; lines: ProposalLine[] }) => g.lines.find((l) => l.id === chosen[g.name]) ?? g.lines[0];
  const blockLines = (b: Block) => (b.kind === "line" ? [b.line] : [pickedLine(b)]);
  const sectionTotal = (s: Section) => s.blocks.flatMap(blockLines).reduce((a, l) => a + l.amount, 0);
  const chosenAddOns = addOns.filter((l) => added[l.id]);
  const work = sections.reduce((a, s) => a + sectionTotal(s), 0) + chosenAddOns.reduce((a, l) => a + l.amount, 0);
  const subtotal = work + adjustments.reduce((a, l) => a + l.amount, 0);
  const left = useCountdown(incentive?.endsAt ?? null);
  const offer = incentive && left !== 0 && !locked ? incentive.amount : 0;
  const savings = Math.min(discount + offer, subtotal);
  const total = Math.max(0, Math.round((subtotal - savings) * 100) / 100);
  const monthly = monthlyFactor ? total * monthlyFactor : null;
  const down = downPercent > 0 ? ` with ${downPercent}% down` : "";
  const pick = (g: string, id: string) => !locked && setPicks({ ...picks, [opt.id]: { ...(picks[opt.id] ?? {}), [g]: id } });
  const itemCount = sections.reduce((a, s) => a + s.blocks.length, 0) + chosenAddOns.length;
  // Every color/material on the items they're getting must be picked before signing (David, 2026-11-28).
  const missing = [...sections.flatMap((s) => s.blocks.flatMap(blockLines).map((l) => ({ l, section: s.name }))), ...chosenAddOns.map((l) => ({ l, section: null as string | null }))]
    .flatMap(({ l, section }) => l.selections.filter((x) => !x.pickedId).map((x) => ({ lineId: l.id, line: l.name, group: x.groupName, groupId: x.groupId, section })));
  const [warn, setWarn] = useState(false);
  // Opens the item's section (they start collapsed) and scrolls to its color/material picker.
  const goToPick = (lineId: string, groupId: string) => {
    const m = missing.find((x) => x.lineId === lineId && x.groupId === groupId) ?? sections.flatMap((sec) => sec.blocks.flatMap(blockLines).filter((l) => l.id === lineId).map(() => ({ section: sec.name })))[0];
    if (m?.section) setExpanded((e) => ({ ...e, [m.section!]: true }));
    setTimeout(() => document.getElementById(`pick-${lineId}-${groupId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  };
  const missingIn = (section: string) => missing.filter((m) => m.section === section).length;
  const [termsOpen, setTermsOpen] = useState(false);
  // Opens the sign / request-changes form and jumps down to it.
  const openStep = (next: "sign" | "changes") => {
    setStep(next);
    setTimeout(() => document.getElementById("respond-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };
  const startSigning = () => {
    if (!missing.length) { setWarn(false); openStep("sign"); return; }
    setWarn(true);
    setExpanded((e) => ({ ...e, ...Object.fromEntries(missing.filter((m) => m.section).map((m) => [m.section!, true])) }));
    setTimeout(() => document.getElementById(`pick-${missing[0].lineId}-${missing[0].groupId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };
  const price = (n: number) => (showLinePrices ? money(n) : null);

  return (
    <div className={`space-y-8 ${present ? "text-[17px]" : ""}`}>
      {options.length > 1 && (
        <section className="print:hidden">
          <h2 className="mb-3 text-2xl font-semibold text-slate-900">Choose your option</h2>
          <div className={`grid gap-4 ${options.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            {options.map((o) => {
              const b = build(o);
              const from = b.sections.flatMap((s) => s.blocks).reduce((a, bl) => a + (bl.kind === "line" ? bl.line.amount : Math.min(...bl.lines.map((l) => l.amount))), 0)
                + b.adjustments.reduce((a, l) => a + l.amount, 0);
              const on = o.id === opt.id;
              return (
                <button key={o.id} type="button" disabled={locked && o.id !== approvedOptionId} onClick={() => setOptId(o.id)}
                  className={`overflow-hidden rounded-3xl border-2 bg-white text-left transition ${on ? "border-[var(--brand)] shadow-lg" : "border-transparent hover:border-slate-300"} disabled:opacity-50`}>
                  {o.imageUrl && <img loading="lazy" decoding="async" src={o.imageUrl} alt="" className="h-40 w-full bg-slate-100 object-cover" />}
                  <div className="flex items-end justify-between gap-2 p-5">
                    <div><p className="text-lg font-semibold text-slate-900">{o.name}</p>
                      <p className="text-sm text-slate-500">from {money(Math.max(0, from - discount), false)}{monthlyFactor ? ` · ${money(Math.max(0, from - discount) * monthlyFactor, false)}/mo` : ""}</p></div>
                    {on && <span className="rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white">Selected</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="space-y-5">
        <h2 className="text-3xl font-semibold text-slate-900">Your project</h2>
        {incentive && left !== 0 && !locked && (
          <div className="flex flex-col gap-2 rounded-3xl bg-[linear-gradient(120deg,#3b0f7a,#c2187a)] px-6 py-5 text-white sm:flex-row sm:items-center sm:gap-4">
            <div className="flex-1"><p className="text-xs uppercase tracking-wider text-white/80 sm:text-sm">{incentive.label}</p>
              <p className="text-xl font-bold sm:text-2xl">Save {money(incentive.amount, false)} if you sign before the timer ends</p></div>
            <p className="font-mono text-2xl font-bold tabular-nums sm:text-3xl">{clock(left)}</p>
          </div>
        )}
        {yardUrl && opt.imageUrl ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <figure className="overflow-hidden rounded-3xl bg-white"><img src={yardUrl} alt="Your yard today" className="h-72 w-full object-cover sm:h-96" />
              <figcaption className="px-6 py-3 text-sm font-medium text-slate-500">Before · your yard today</figcaption></figure>
            <figure className="overflow-hidden rounded-3xl bg-white"><img src={opt.imageUrl} alt={`Design for ${opt.name}`} className="h-72 w-full object-contain sm:h-96" />
              <figcaption className="px-6 py-3 text-sm font-medium text-[var(--brand)]">After · your design ({opt.name})</figcaption></figure>
          </div>
        ) : (opt.imageUrl || yardUrl) && (
          <figure className="overflow-hidden rounded-3xl bg-white">
            <img src={(opt.imageUrl ?? yardUrl)!} alt={opt.imageUrl ? `Design for ${opt.name}` : "Your yard today"} className="max-h-[560px] w-full object-contain" />
            <figcaption className="px-6 py-3 text-sm text-slate-500">{opt.imageUrl ? `Your design · ${opt.name}` : "Your yard today"}</figcaption>
          </figure>
        )}
        {pergola?.[opt.id] && (
          <section className="space-y-3 rounded-3xl bg-white p-5 sm:p-6">
            <h3 className="text-xl font-semibold text-slate-900">Your pergola</h3>
            {pergola[opt.id]}
          </section>
        )}
        {bbq?.[opt.id] && (
          <section className="space-y-3 rounded-3xl bg-white p-5 sm:p-6">
            <h3 className="text-xl font-semibold text-slate-900">Your outdoor kitchen</h3>
            {bbq[opt.id]}
          </section>
        )}

        {!locked && missing.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-amber-50 px-5 py-4 ring-2 ring-amber-300 print:hidden">
            <span className="text-2xl" aria-hidden>🎨</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">Choose your colors &amp; materials</p>
              <p className="text-sm text-slate-600">{missing.length} still to pick: {missing.slice(0, 3).map((m) => m.group).join(", ")}{missing.length > 3 ? "…" : ""}</p>
            </div>
            <button type="button" onClick={() => goToPick(missing[0].lineId, missing[0].groupId)} className="rounded-full bg-[var(--brand)] px-5 py-2.5 font-semibold text-white">Choose now →</button>
          </div>
        )}

        {sections.map((s) => {
          const open = !!expanded[s.name];
          const toPick = locked ? 0 : missingIn(s.name);
          const thumb = s.blocks.flatMap(blockLines).find((l) => l.imageUrl)?.imageUrl;
          return (
            <div key={s.name}>
              <button type="button" onClick={() => setExpanded({ ...expanded, [s.name]: !open })} aria-expanded={open} className="flex w-full items-center gap-3 py-2 text-left">
                <span className={`text-slate-500 transition ${open ? "" : "-rotate-90"}`}>⌄</span>
                {thumb && <img loading="lazy" decoding="async" src={thumb} alt="" className="h-12 w-12 rounded-lg object-cover" />}
                <span className="flex-1 text-xl font-semibold text-slate-900">{s.name}</span>
                <span className="flex flex-col items-end gap-1">
                  {toPick > 0 && <span className="rounded-full bg-amber-100 px-3 py-0.5 text-xs font-medium text-amber-800">🎨 {toPick} to choose</span>}
                  <span className="rounded-full bg-white px-3 py-0.5 text-xs text-slate-700">{s.blocks.length} item{s.blocks.length === 1 ? "" : "s"}</span>
                  {showLinePrices && <span className="font-semibold tabular-nums text-slate-900">{money(sectionTotal(s))}</span>}
                </span>
              </button>
              {open && (
                <div className="ml-2 space-y-4 border-l border-slate-300 pl-4 pt-2 sm:ml-3 sm:pl-6">
                  {s.blocks.map((b) => b.kind === "line" ? <ItemCard key={b.line.id} line={b.line} price={price(b.line.amount)} showLinePrices={showLinePrices} onChoose={choose} locked={locked} />
                    : <ChoiceCard key={b.name} name={b.name} lines={b.lines} chosenId={pickedLine(b).id} onPick={(id) => pick(b.name, id)} locked={locked} showLinePrices={showLinePrices} onChoose={choose} />)}
                </div>
              )}
            </div>
          );
        })}

        {addOns.length > 0 && (
          <div>
            <h3 className="py-2 text-xl font-semibold text-slate-900">Optional upgrades</h3>
            <div className="ml-2 space-y-4 border-l border-slate-300 pl-4 pt-2 sm:ml-3 sm:pl-6">
              {addOns.map((l) => (
                <ItemCard key={l.id} line={l} price={`+${money(l.amount)}`} showLinePrices={showLinePrices} onChoose={choose} locked={locked}
                  action={!locked && (
                    <button type="button" onClick={() => setAdded({ ...added, [l.id]: !added[l.id] })}
                      className={`rounded-full px-4 py-1.5 text-sm font-medium ${added[l.id] ? "bg-slate-900 text-white" : "bg-[var(--brand)]/10 text-[var(--brand)]"}`}>{added[l.id] ? "✓ Added" : "+ Add to project"}</button>)} />
              ))}
            </div>
          </div>
        )}
      </section>

      {nextSteps}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-3xl font-semibold text-slate-900">Project summary</h2>
          <span className="print:hidden"><PrintButton label="Download PDF" className="text-sm font-medium text-[var(--brand)]" /></span>
        </div>
        <div className="rounded-3xl bg-white p-5 sm:p-7">
          <div className="flex justify-between border-b border-slate-100 pb-3 text-lg font-semibold"><span>{opt.name}</span>{showLinePrices && <span className="tabular-nums">{money(work)}</span>}</div>
          {sections.map((s) => (
            <div key={s.name} className="border-b border-slate-100 py-3">
              {sections.length > 1 && <div className="flex justify-between font-medium text-slate-900"><span>{s.name}</span>{showLinePrices && <span className="tabular-nums">{money(sectionTotal(s))}</span>}</div>}
              {s.blocks.flatMap(blockLines).map((l) => <SummaryRow key={l.id} l={l} showLinePrices={showLinePrices} onGo={locked ? undefined : goToPick} />)}
            </div>
          ))}
          {chosenAddOns.length > 0 && (
            <div className="border-b border-slate-100 py-3">
              <div className="font-medium text-slate-900">Upgrades</div>
              {chosenAddOns.map((l) => <SummaryRow key={l.id} l={l} showLinePrices={showLinePrices} onGo={locked ? undefined : goToPick} />)}
            </div>
          )}
          <dl className="space-y-1 pt-3 text-sm">
            <div className="flex justify-between text-slate-500"><dt>Items included</dt><dd>{itemCount}</dd></div>
            {adjustments.length > 0 && <div className="flex justify-between text-slate-600"><dt>Subtotal</dt><dd className="tabular-nums">{money(work)}</dd></div>}
            {adjustments.map((l) => (
              <div key={l.id} className={`flex justify-between ${l.amount < 0 ? "text-green-700" : "text-slate-600"}`}><dt>{l.name}</dt><dd className="tabular-nums">{l.amount < 0 ? `−${money(-l.amount)}` : money(l.amount)}</dd></div>))}
            {savings - offer > 0 && <div className="flex justify-between text-green-700"><dt>Your savings</dt><dd className="tabular-nums">−{money(savings - offer)}</dd></div>}
            {offer > 0 && <div className="flex justify-between text-green-700"><dt>{incentive!.label} (ends in {clock(left)})</dt><dd className="tabular-nums">−{money(Math.min(offer, savings))}</dd></div>}
            <div className="flex justify-between pt-1 text-lg font-semibold text-slate-900"><dt>Total</dt><dd className="tabular-nums">{money(total)}</dd></div>
            {monthly && <div className="flex justify-between text-slate-600"><dt>Or with GoodLeap financing{down}, as low as</dt><dd className="tabular-nums">{money(monthly, false)}/mo</dd></div>}
          </dl>
        </div>
      </section>

      {termsText?.trim() && (
        <section className="print:break-before-page">
          <button type="button" onClick={() => setTermsOpen(!termsOpen)} aria-expanded={termsOpen} className="flex w-full items-center gap-3 py-2 text-left print:hidden">
            <span className={`text-slate-500 transition ${termsOpen ? "" : "-rotate-90"}`}>⌄</span>
            <span className="flex-1 text-xl font-semibold text-slate-900">Contract terms</span>
            <span className="text-sm text-[var(--brand)]">{termsOpen ? "Hide" : "Read"}</span>
          </button>
          <h2 className="hidden text-xl font-semibold text-slate-900 print:block">Contract terms</h2>
          <div className={`${termsOpen ? "" : "hidden"} mt-2 whitespace-pre-wrap rounded-3xl bg-white p-5 text-sm leading-relaxed text-slate-700 print:block sm:p-7`}>{termsText}</div>
        </section>
      )}

      {!locked && step !== "view" && (
        <form id="respond-form" action={async (f) => { setBusy(true); await respond(f); }} className="scroll-mt-4 space-y-4 rounded-3xl border-2 border-[var(--brand)] bg-white p-6 print:hidden">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="optionId" value={opt.id} />
          {groups.map((g) => <input key={g.name} type="hidden" name="choice" value={pickedLine(g).id} />)}
          {chosenAddOns.map((l) => <input key={l.id} type="hidden" name="addOn" value={l.id} />)}
          {opt.lines.flatMap((l) => l.selections.filter((s) => s.pickedId).map((s) => <input key={`${l.id}|${s.groupId}`} type="hidden" name="sel" value={`${l.id}|${s.groupId}|${s.pickedId}`} />))}
          {present && <input type="hidden" name="present" value="1" />}
          {step === "sign" ? (<>
            <h2 className="text-xl font-semibold text-slate-900">Approve {opt.name} for {money(total)}</h2>
            <label className="block text-sm font-medium text-slate-700">Your full name
              <input name="name" required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5" /></label>
            <SignaturePad onChange={setSig} />
            <input type="hidden" name="signature" value={sig ?? ""} />
            {terms}
            <label className="flex items-start gap-3 rounded-xl bg-[#f3f2ef] p-3 text-sm text-slate-700">
              <input type="checkbox" name="agree" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--brand)]" />
              <span>I approve this proposal and agree to the contract terms above. My signature signs the contract for {money(total)}.</span></label>
            <div className="flex gap-2">
              <button disabled={!name.trim() || !sig || !agree || busy || missing.length > 0} name="intent" value="approve" className="rounded-full bg-[var(--brand)] px-7 py-3 font-semibold text-white disabled:opacity-40">{busy ? "Saving…" : "Approve & sign contract"}</button>
              <button type="button" onClick={() => setStep("view")} className="rounded-full px-4 py-3 text-sm text-slate-600">Back</button>
            </div>
          </>) : (<>
            <h2 className="text-xl font-semibold text-slate-900">What would you like changed?</h2>
            <label className="block text-sm font-medium text-slate-700">Your name<input name="name" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5" /></label>
            <textarea name="message" required rows={4} className="w-full rounded-xl border border-slate-300 px-3 py-2.5" placeholder="Tell us what to adjust and we'll send an updated proposal." />
            <div className="flex gap-2">
              <button disabled={busy} name="intent" value="changes" className="rounded-full bg-slate-900 px-7 py-3 font-semibold text-white disabled:opacity-40">Send request</button>
              <button type="button" onClick={() => setStep("view")} className="rounded-full px-4 py-3 text-sm text-slate-600">Back</button>
            </div>
          </>)}
        </form>
      )}

      {/* Pinned total */}
      <div className="sticky bottom-3 z-20 print:hidden">
        {warn && missing.length > 0 && !locked && (
          <div className="mb-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow">
            <p className="font-semibold">Choose {missing.length === 1 ? "this color" : "these colors"} before signing:</p>
            <ul className="mt-1 space-y-0.5">{missing.map((m) => (
              <li key={`${m.lineId}-${m.groupId}`}><button type="button" className="underline" onClick={() => goToPick(m.lineId, m.groupId)}>{m.group} for {m.line}</button></li>))}</ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-3xl bg-white px-5 py-4 shadow-[0_8px_30px_rgba(0,0,0,0.12)]">
          {!locked && step === "view" ? (
            <div className="flex flex-1 flex-wrap gap-2">
              <button type="button" onClick={startSigning} className="rounded-full bg-[var(--brand)] px-6 py-3 font-semibold text-white">Approve &amp; sign</button>
              <button type="button" onClick={() => openStep("changes")} className="rounded-full border border-slate-300 px-5 py-3 text-sm font-medium text-slate-700">Request changes</button>
            </div>
          ) : <p className="flex-1 text-sm text-slate-600">{locked ? "Approved. Thank you!" : "Finish below to approve."}</p>}
          <div className="text-right">
            <p className="text-xs text-slate-500">{locked ? "Approved price" : "Estimated price"}</p>
            <p className="text-2xl font-bold tabular-nums text-slate-900 sm:text-3xl">{money(total)}</p>
            {monthly && <p className="text-sm font-medium text-[var(--brand)]">or {money(monthly, false)}/mo with GoodLeap{down}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Seconds left until `endsAt` (ticks every second); 0 when there's no offer or it ended. */
function useCountdown(endsAt: string | null) {
  // Unknown (-1) until mounted, so the server and browser render the same text; the server already checked it's live.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => { if (!endsAt) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [endsAt]);
  if (!endsAt) return 0;
  return now === null ? -1 : Math.max(0, Math.floor((new Date(endsAt).getTime() - now) / 1000));
}
const clock = (s: number) => { if (s < 0) return "--:--:--"; const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return `${d ? `${d}d ` : ""}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}`; };

function Price({ line, label, showLinePrices }: { line: ProposalLine; label: string | null; showLinePrices: boolean }) {
  const q = qtyText(line);
  return (
    <div className="shrink-0 text-right">
      {label && <p className="text-xl font-semibold tabular-nums text-slate-900">{label}</p>}
      {showLinePrices && line.qty !== 1 && !line.qtyNote && <p className="text-sm text-slate-500">{q.per}</p>}
      <p className={label ? "text-sm text-slate-500" : "rounded-full bg-[#f3f2ef] px-3 py-1 text-sm font-medium text-slate-700"}>{q.qty}</p>
    </div>
  );
}

function ItemCard({ line, price, showLinePrices, action, onChoose, locked }: { line: ProposalLine; price: string | null; showLinePrices: boolean; action?: React.ReactNode; onChoose: Choose; locked: boolean }) {
  const body = line.imageUrl || line.description;
  return (
    <article className="rounded-3xl bg-white p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <h4 className="text-lg font-medium text-slate-900">{line.name}</h4>
        <Price line={line} label={price} showLinePrices={showLinePrices} />
      </div>
      {body && (
        <div className={`mt-4 grid overflow-hidden rounded-2xl bg-[#f3f2ef] ${line.imageUrl ? "sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : ""}`}>
          {line.imageUrl && <img loading="lazy" decoding="async" src={line.imageUrl} alt="" className="h-56 w-full object-cover sm:h-full sm:min-h-56" />}
          {line.description && <p className="self-center whitespace-pre-line p-5 text-slate-700">{line.description}</p>}
        </div>
      )}
      {line.selections.map((s) => <SelectionPicker key={s.groupId} line={line} s={s} onChoose={onChoose} locked={locked} />)}
      {action && <div className="mt-4">{action}</div>}
    </article>
  );
}

function ChoiceCard({ name, lines, chosenId, onPick, locked, showLinePrices, onChoose }: { name: string; lines: ProposalLine[]; chosenId: string; onPick: (id: string) => void; locked: boolean; showLinePrices: boolean; onChoose: Choose }) {
  const [all, setAll] = useState(false);
  const sel = lines.find((l) => l.id === chosenId) ?? lines[0];
  const others = lines.filter((l) => l.id !== sel.id);
  const tiles = all ? others : others.slice(0, others.length > 4 ? 3 : 4);
  const more = others.length - tiles.length;
  const diff = (l: ProposalLine) => l.amount - sel.amount;
  return (
    <article className="rounded-3xl bg-white p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <h4 className="text-lg font-medium text-slate-900">{name}</h4>
        <Price line={sel} label={showLinePrices ? money(sel.amount) : null} showLinePrices={showLinePrices} />
      </div>
      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <div className={`relative grid overflow-hidden rounded-2xl bg-[#f3f2ef] ${sel.imageUrl ? "sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : ""}`}>
          {sel.imageUrl && <img loading="lazy" decoding="async" src={sel.imageUrl} alt="" className="h-56 w-full object-cover sm:h-full sm:min-h-56" />}
          <div className="self-center p-5 pt-10">
            <span className="absolute right-3 top-3 rounded-full bg-slate-900 px-3 py-1 text-xs font-medium text-white">Selected</span>
            <p className="text-lg font-medium text-slate-900">{sel.name}</p>
            {sel.description && <p className="mt-1 whitespace-pre-line text-slate-700">{sel.description}</p>}
            {!locked && others.length > 0 && <p className="mt-2 text-sm text-slate-500">Pick a different option to see the price change.</p>}
          </div>
        </div>
        {!locked && others.length > 0 && (
          <div className="rounded-2xl bg-[#f3f2ef] p-2">
            <div className="grid grid-cols-2 gap-2">
              {tiles.map((l) => (
                <button key={l.id} type="button" onClick={() => onPick(l.id)} title={l.name}
                  className="group relative h-24 overflow-hidden rounded-xl bg-white text-left ring-[var(--brand)] hover:ring-2">
                  {l.imageUrl ? <img loading="lazy" decoding="async" src={l.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : null}
                  <span className={`absolute inset-x-0 bottom-0 p-1.5 text-xs font-medium ${l.imageUrl ? "bg-gradient-to-t from-black/70 to-transparent text-white" : "text-slate-800"}`}>
                    <span className="line-clamp-2">{l.name}</span>
                    <span className={l.imageUrl ? "text-white/90" : "text-slate-500"}>{diff(l) === 0 ? "same price" : `${diff(l) > 0 ? "+" : "−"}${money(Math.abs(diff(l)), false)}`}</span>
                  </span>
                </button>
              ))}
              {more > 0 && <button type="button" onClick={() => setAll(true)} className="h-24 rounded-xl bg-slate-600 text-xl font-semibold text-white">+{more}</button>}
            </div>
            <button type="button" onClick={() => setAll(!all)} className="mt-2 w-full rounded-xl bg-[var(--brand)]/10 py-2.5 text-sm font-medium text-[var(--brand)]">{all ? "Fewer" : "Other options"}</button>
          </div>
        )}
      </div>
      {sel.selections.map((s) => <SelectionPicker key={s.groupId} line={sel} s={s} onChoose={onChoose} locked={locked} />)}
    </article>
  );
}

type Choose = (lineId: string, groupId: string, optionId: string) => void;

/** "Choose your paver color": a big preview of the pick and a row of swatches to tap through. Tapping the preview opens it full screen. */
function SelectionPicker({ line, s, onChoose, locked }: { line: ProposalLine; s: LineSelectionView; onChoose: Choose; locked: boolean }) {
  const picked = s.options.find((o) => o.id === s.pickedId) ?? null;
  const [peek, setPeek] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const shown = s.options.find((o) => o.id === peek) ?? picked;
  const extra = (o: { unitDiff: number }) => Math.round(o.unitDiff * line.qty);
  const extraText = (o: { unitDiff: number }) => (extra(o) ? `${extra(o) > 0 ? "+" : "−"}${money(Math.abs(extra(o)), false)}` : "same price");
  const z = zoom === null ? null : s.options[zoom];
  useEffect(() => {
    if (zoom === null) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoom(null);
      if (e.key === "ArrowRight") setZoom((i) => (i === null ? i : (i + 1) % s.options.length));
      if (e.key === "ArrowLeft") setZoom((i) => (i === null ? i : (i - 1 + s.options.length) % s.options.length));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [zoom, s.options.length]);
  return (
    <div id={`pick-${line.id}-${s.groupId}`} className={`mt-4 scroll-mt-24 rounded-2xl p-4 ${!picked && !locked ? "bg-amber-50 ring-2 ring-amber-300" : "bg-[#f3f2ef]"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-slate-900">{s.groupName}: {picked ? <span className="text-[var(--brand)]">{picked.name}</span> : <span className="text-amber-700">{locked ? "to be decided" : "choose one"}</span>}</p>
        {!locked && <p className="text-xs text-slate-500">Tap a swatch to choose. Tap 🔍 to see it up close.</p>}
      </div>
      {shown && (shown.imageUrl || shown.description) && (
        <div className="mt-3 flex items-center gap-4">
          {shown.imageUrl && (
            <button type="button" onClick={() => setZoom(s.options.indexOf(shown))} className="group relative shrink-0" aria-label={`See ${shown.name} up close`}>
              <img src={shown.imageUrl} alt={shown.name} className="h-32 w-32 rounded-xl object-cover sm:h-44 sm:w-44" />
              <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-2 py-1 text-xs text-white">🔍 Zoom</span>
            </button>
          )}
          <div><p className="font-medium text-slate-900">{shown.name}</p>{shown.description && <p className="text-sm text-slate-600">{shown.description}</p>}
            {extra(shown) !== 0 && <p className="text-sm text-slate-600">{extraText(shown)}</p>}</div>
        </div>
      )}
      {!locked && (
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7" onPointerLeave={() => setPeek(null)}>
          {s.options.map((o, i) => {
            const on = o.id === s.pickedId;
            return (
              <div key={o.id} className={`relative overflow-hidden rounded-xl bg-white ring-offset-2 ${on ? "ring-[3px] ring-[var(--brand)]" : "hover:ring-2 hover:ring-slate-300"}`}>
                {/* Hover preview only for a mouse: on an iPad a hover effect makes Safari swallow the first tap. */}
                <button type="button" title={o.name} onClick={() => onChoose(line.id, s.groupId, o.id)} onPointerEnter={(e) => e.pointerType === "mouse" && setPeek(o.id)}
                  aria-pressed={on} className="block w-full text-left">
                  {o.imageUrl ? <img loading="lazy" decoding="async" src={o.imageUrl} alt="" className="aspect-square w-full object-cover" /> : <span className="grid aspect-square w-full place-items-center bg-slate-200 p-1 text-center text-xs text-slate-600">{o.name}</span>}
                  <span className="block truncate px-2 pt-1.5 text-xs font-medium text-slate-800">{o.name}</span>
                  <span className={`block px-2 pb-1.5 text-[11px] ${on ? "font-semibold text-[var(--brand)]" : "text-slate-500"}`}>{on ? "✓ Selected" : extra(o) ? extraText(o) : "\u00a0"}</span>
                </button>
                {on && <span className="pointer-events-none absolute left-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-[var(--brand)] text-sm text-white shadow">✓</span>}
                {o.imageUrl && <button type="button" onClick={() => setZoom(i)} aria-label={`See ${o.name} up close`}
                  className="absolute right-1.5 top-1.5 grid h-9 w-9 place-items-center rounded-full bg-black/55 text-base text-white">🔍</button>}
              </div>
            );
          })}
        </div>
      )}
      {z && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black/90 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]" role="dialog" aria-modal="true" aria-label={z.name}>
          <div className="flex items-center justify-between gap-3 text-white">
            <div className="min-w-0"><p className="truncate text-lg font-semibold">{z.name}</p><p className="text-sm text-white/70">{s.groupName} · {extraText(z)}</p></div>
            <button type="button" onClick={() => setZoom(null)} className="shrink-0 rounded-full bg-white/15 px-4 py-2 text-sm font-medium">Close ✕</button>
          </div>
          <div className="relative my-4 flex min-h-0 flex-1 items-center justify-center">
            {z.imageUrl && <img src={z.imageUrl} alt={z.name} className="h-full w-full object-contain" />}
            {s.options.length > 1 && <>
              <button type="button" onClick={() => setZoom((zoom! - 1 + s.options.length) % s.options.length)} aria-label="Previous" className="absolute left-0 grid h-12 w-12 place-items-center rounded-full bg-white/20 text-2xl text-white">‹</button>
              <button type="button" onClick={() => setZoom((zoom! + 1) % s.options.length)} aria-label="Next" className="absolute right-0 grid h-12 w-12 place-items-center rounded-full bg-white/20 text-2xl text-white">›</button>
            </>}
          </div>
          {z.description && <p className="mb-3 text-center text-sm text-white/80">{z.description}</p>}
          {!locked && (z.id === s.pickedId
            ? <p className="rounded-xl bg-white/15 py-3 text-center font-semibold text-white">✓ Selected</p>
            : <button type="button" onClick={() => { onChoose(line.id, s.groupId, z.id); setZoom(null); }} className="rounded-xl bg-[var(--brand)] py-3 text-base font-semibold text-white">Choose {z.name}</button>)}
        </div>
      )}
    </div>
  );
}

function SummaryRow({ l, showLinePrices, onGo }: { l: ProposalLine; showLinePrices: boolean; onGo?: (lineId: string, groupId: string) => void }) {
  const q = qtyText(l);
  return (
    <div className="flex items-center gap-3 py-2 pl-2 sm:pl-6">
      {l.imageUrl ? <img loading="lazy" decoding="async" src={l.imageUrl} alt="" className="h-11 w-11 shrink-0 rounded-lg object-cover" /> : <span className="h-11 w-11 shrink-0 rounded-lg bg-[#f3f2ef]" />}
      <div className="min-w-0 flex-1"><p className="text-slate-900">{l.name}</p>{l.description && <p className="truncate text-sm text-slate-500">{l.description}</p>}
        {l.selections.map((s) => <p key={s.groupId} className="text-sm text-slate-600">{s.groupName}: {s.options.find((o) => o.id === s.pickedId)?.name ?? (onGo
          ? <button type="button" onClick={() => onGo(l.id, s.groupId)} className="font-medium text-amber-700 underline print:no-underline">not chosen yet · tap to choose →</button>
          : <span className="text-amber-700">not chosen yet</span>)}</p>)}</div>
      <span className="shrink-0 text-sm text-slate-500">{showLinePrices ? <><span className="hidden sm:inline">{q.per}, </span>{q.qty}</> : q.qty}</span>
      {showLinePrices && <span className="w-28 text-right tabular-nums text-slate-900">{money(l.amount)}</span>}
    </div>
  );
}

function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false), drew = useRef(false);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = ref.current!, r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const ctx = () => { const x = ref.current!.getContext("2d")!; x.lineWidth = 3; x.lineCap = "round"; x.lineJoin = "round"; x.strokeStyle = "#0f172a"; return x; };
  return (
    <div>
      <div className="flex items-baseline justify-between"><span className="text-sm font-medium text-slate-700">Sign here</span>
        <button type="button" className="text-xs text-slate-500 underline" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); drew.current = false; onChange(null); }}>Clear</button></div>
      <canvas ref={ref} width={900} height={240} className="mt-1 h-32 w-full touch-none rounded-xl border border-dashed border-slate-400 bg-slate-50 sm:h-40"
        onPointerDown={(e) => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const p = pos(e); const x = ctx(); x.beginPath(); x.moveTo(p.x, p.y); }}
        onPointerMove={(e) => { if (!drawing.current) return; const p = pos(e); const x = ctx(); x.lineTo(p.x, p.y); x.stroke(); drew.current = true; }}
        onPointerUp={() => { drawing.current = false; if (drew.current) onChange(ref.current!.toDataURL("image/png")); }} />
    </div>
  );
}
