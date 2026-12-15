"use client";
/**
 * Price book › an item › Design tool (David 2026-12-03): everything about how the item works in the site drawing tool,
 * kept with the item so it's all in one place. Its section in the drawing's product list, what it draws as, how it
 * looks on the drawing (pattern or plain colour, outline colour and dashes) and how the drawn amount becomes the quote
 * quantity (as measured, rolls, 1 per X, waste %, minimum). The fields post with the price book form (saveProductAction).
 */
import { brickCss } from "@/components/site-drawing/brick-line";
import { useEffect, useState } from "react";
import { BLOCK_H_IN, BLOCK_L_IN, CATEGORIES, LINE_COLORS, PALLET_SIZES, PATTERNS, START_TOOLS, ROLL_MAX_FT, ROLL_WIDTH_FT, SQFT_PER_TON, STONE_PRICE_DEFAULT, CAP_PRICE_DEFAULT, categoryForProduct, stoneOf, dashArray, isReference, isTonItem, isFillItem, FILL_TONS_PER_YD, FILL_IN_DEFAULT, isTurfItem, type LineLook, type ProductDraw } from "@/lib/site-drawing";
import { builtInFill, solidFill } from "@/components/site-drawing/textures";
import { PlantModelPicker } from "@/components/site-drawing/plant-model-picker";
import { guessPlantModel, plantModel, type PlantModelKey } from "@/lib/plant-models";

const input = "rounded-md border border-slate-300 bg-white px-2 py-2 text-base sm:py-1.5 sm:text-sm";
const KIND_LABEL = { area: "Areas (sq ft)", line: "Lines (ft)", count: "Symbols (each)" } as const;

export function DesignToolFields({ name, unit, section, draw, look, sections, swatchUrl, price, installItem, wallInstall }: {
  /** The block wall installation item (per block laid), the default labor for block wall items */
  wallInstall?: { name: string; price: number } | null;
  /** The item's price (the turf roll price for turf) and the price book's turf installation item */
  price?: number | null; installItem?: { name: string; price: number } | null;
  name?: string; unit?: string; section?: string | null; draw: ProductDraw | null; look: LineLook | null; sections: string[]; swatchUrl?: string | null;
}) {
  const [as, setAs] = useState(draw?.as ?? "");
  const [pattern, setPattern] = useState(draw?.pattern ?? "");
  const [fill, setFill] = useState(draw?.fill ?? "#16a34a");
  const [rule, setRule] = useState(draw?.rule ?? "auto");
  const [color, setColor] = useState(look?.color ?? "");
  const [dash, setDash] = useState(look?.dash ?? "");
  const [preview, setPreview] = useState<string | null>(null);
  const [plant, setPlant] = useState<PlantModelKey | null>(draw?.plant ?? null);
  const p = { name: name ?? "", unit: unit ?? "EACH", section: section ?? null };
  const guess = categoryForProduct({ ...p, draw: rule === "blocks" || rule === "fill" ? { rule } : null });
  const cat = as || guess, kind = CATEGORIES.find((c) => c.key === cat)?.kind ?? "area";
  // what "Automatic" does for this item today, so the choice is clear
  const autoFill = isFillItem({ ...p, draw: null });
  const autoRule = autoFill ? `fill dirt: sq ft × height → tons at ${FILL_TONS_PER_YD} tons/cu yd` : isTurfItem({ ...p, draw: null }) ? `turf rolls, ${ROLL_WIDTH_FT} ft wide up to ${ROLL_MAX_FT} ft` : isTonItem({ ...p, draw: null }, "area") ? `1 ton per ${SQFT_PER_TON} sq ft` : "as measured";
  useEffect(() => {
    const f = pattern === "none" ? solidFill(fill) : pattern ? builtInFill(pattern) : swatchUrl ? { url: swatchUrl } : builtInFill(cat);
    setPreview(f?.url ?? null);
  }, [pattern, fill, cat, swatchUrl]);
  const unitWord = unit === "LINFT" ? "ft" : "sq ft";
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border-2 border-amber-200 bg-amber-50/40 p-3 sm:col-span-6" data-testid="design-tool-fields">
      <input type="hidden" name="hasDraw" value="1" />
      <legend className="px-1 text-sm font-semibold text-slate-900">Design tool</legend>
      <p className="text-xs text-slate-500">How this item works in the site drawing tool.</p>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-600">Section in the design tool&apos;s product list
          <input name="drawSection" list="dt-sections" defaultValue={draw?.section ?? ""} placeholder={section ? `Same as proposal (${section})` : "e.g. Turf, Pavers, Lighting"} className={`${input} block w-full`} />
          <span className="mt-0.5 block text-[11px] text-slate-400">Type a new name to start a new section.</span></label>
        <label className="text-xs text-slate-600">Draws as
          <select name="drawAs" value={as} onChange={(e) => setAs(e.target.value)} className={`${input} block w-full`}>
            <option value="">Automatic ({CATEGORIES.find((c) => c.key === guess)?.label ?? "Other"})</option>
            {(["area", "line", "count"] as const).map((k) => (
              <optgroup key={k} label={KIND_LABEL[k]}>{CATEGORIES.filter((c) => c.kind === k && !isReference(c.key)).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</optgroup>))}
          </select>
          <span className="mt-0.5 block text-[11px] text-slate-400">Areas need a sq ft item, lines a lin ft item.</span></label>
        {kind !== "count" && <label className="text-xs text-slate-600">Opens with (the tool when it&apos;s picked)
          <select name="drawTool" defaultValue={draw?.tool ?? ""} className={`${input} block w-full`} data-testid="draw-tool">
            <option value="">Automatic ({kind === "line" ? (/drain|pipe|wire|wiring|poly|tube|tubing|conduit|drip/i.test(p.name) ? "Draw Freehand" : "Continuous Lines") : "Fill Area - Pick Internal Point"})</option>
            {START_TOOLS.filter((t) => (t.kinds as readonly string[]).includes(kind) && (t.key !== "roll" || isTurfItem({ ...p, draw: null }) || rule === "rolls")).map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select></label>}
        <label className="flex items-center gap-2 self-center text-sm text-slate-700"><input type="checkbox" name="drawShow" defaultChecked={!draw?.hide} className="h-5 w-5" /> Show in the design tool</label>
      </div>

      <input type="hidden" name="drawPlant" value={cat === "tree" ? plant ?? "" : ""} />
      {cat === "tree" && <div className="rounded-lg bg-white p-3" data-testid="plant-model">
        <p className="text-xs font-semibold text-slate-700">Looks like (in View in 3D and on the drawing)</p>
        <p className="mb-2 text-[11px] text-slate-500">Automatic guesses from the name: {plantModel(guessPlantModel(p.name, 5)).label}. A rep can still change a single plant on a drawing.</p>
        <PlantModelPicker value={plant} auto={guessPlantModel(p.name, 5)} onPick={setPlant} />
      </div>}

      <div className="flex flex-wrap items-start gap-4 rounded-lg bg-white p-3">
        <span className="h-20 w-20 shrink-0 rounded-lg border border-slate-200" data-testid="look-preview"
          style={{ backgroundColor: kind === "area" ? undefined : "#f8fafc", backgroundImage: kind === "area" && preview ? `url(${preview})` : undefined, backgroundSize: "40px 40px",
            outline: color ? `4px ${dash === "dashed" ? "dashed" : dash === "dotted" ? "dotted" : dash === "brick" ? "double" : "solid"} ${color}` : undefined, outlineOffset: "-4px" }} aria-hidden>
          {kind !== "area" && dash === "brick" && <span className="mx-auto mt-[34px] block h-3 w-16" style={brickCss(color || "#9a3412")} />}
          {kind !== "area" && dash !== "brick" && <svg viewBox="0 0 80 80" className="h-full w-full"><line x1="8" y1="40" x2="72" y2="40" stroke={color || (CATEGORIES.find((c) => c.key === cat)?.color ?? "#111827")} strokeWidth="5"
            strokeLinecap={dash === "dotted" ? "round" : "butt"} strokeDasharray={dashArray((dash || null) as LineLook["dash"], 5)?.join(" ")} /></svg>}
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-xs font-semibold text-slate-700">Look on the drawing</p>
          {kind === "area" && <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 max-w-full text-xs text-slate-600">Fill
              <select name="drawPattern" value={pattern} onChange={(e) => setPattern(e.target.value)} className={`${input} block w-full max-w-full`}>
                <option value="">{swatchUrl ? "Swatch picture" : "Automatic (by type)"}</option>
                {PATTERNS.map((x) => <option key={x.key} value={x.key}>{x.label} pattern</option>)}
                <option value="none">Plain colour</option>
              </select></label>
            {pattern === "none" && <label className="text-xs text-slate-600">Colour<input type="color" name="drawFill" value={fill} onChange={(e) => setFill(e.target.value)} className="block h-10 w-14 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5" /></label>}
          </div>}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-slate-600">{kind === "area" ? "Outline" : "Line"} colour</span>
            <input type="hidden" name="lookColor" value={color} />
            {LINE_COLORS.map((c) => <button type="button" key={c.key} onClick={() => setColor(c.color)} aria-label={`${kind === "area" ? "Outline" : "Line"} colour ${c.label}`} title={c.label} aria-pressed={color === c.color}
              className={`h-8 w-8 rounded-full ring-offset-2 ${color === c.color ? "ring-[3px] ring-slate-900" : "ring-1 ring-slate-300"}`} style={{ background: c.color }} />)}
            <label className={`relative h-8 w-8 cursor-pointer overflow-hidden rounded-full ring-offset-2 ${color && !LINE_COLORS.some((c) => c.color === color) ? "ring-[3px] ring-slate-900" : "ring-1 ring-slate-300"}`} title="Any colour"
              style={{ background: color && !LINE_COLORS.some((c) => c.color === color) ? color : "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}>
              <input type="color" value={color || "#111827"} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pick any colour" /></label>
            <button type="button" onClick={() => setColor("")} className={`h-8 rounded-full px-2.5 text-xs font-semibold ${!color ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>Auto</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-600">{kind === "area" ? "Outline" : "Line"}</span>
            <input type="hidden" name="lookDash" value={dash} />
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold">
              {([["", "Solid"], ["dashed", "Dashed"], ["dotted", "Dotted"], ["brick", "Pavers"]] as const).map(([d, n]) => (
                <button type="button" key={n} onClick={() => setDash(d)} aria-pressed={dash === d} className={`rounded-md px-3 py-1.5 ${dash === d ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}>{n}</button>))}
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2 rounded-lg bg-white p-3">
        <label className="block text-xs font-semibold text-slate-700">Quantity on the quote
          <select name="drawRule" value={rule} onChange={(e) => setRule(e.target.value as typeof rule)} className={`${input} mt-1 block w-full font-normal`}>
            <option value="auto">Automatic ({autoRule})</option>
            <option value="measure">As measured ({unitWord} drawn)</option>
            {unit === "SQFT" && <option value="overage">Installed + pallets (pavers: labor on the area, product rounded up to whole pallets)</option>}
            {unit === "SQFT" && <option value="rolls">By the roll (turf-style: labor on the area, product on full rolls)</option>}
            <option value="per">1 per amount (tons, pallets, bags…)</option>
            <option value="fill">Fill dirt by the ton (sq ft × fill height → cubic yards → tons)</option>
            <option value="blocks">Block wall (blocks from length × layers, labor per block laid, footing per ft)</option>
          </select></label>
        {(rule === "rolls" || (rule === "auto" && isTurfItem({ ...p, draw: null }))) && <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3" data-testid="turf-prices">
          <p className="text-xs font-semibold text-emerald-900">Turf pricing (one line on the quote, two rates)</p>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-slate-600">Installed price ($ per sq ft drawn)<input name="drawInstallPrice" type="number" step="0.01" min={0} defaultValue={draw?.installPrice ?? ""} placeholder={installItem ? String(installItem.price) : "0"} className={`${input} block w-36`} /></label>
            <label className="text-xs text-slate-600">Install cost ($ per sq ft)<input name="drawInstallCost" type="number" step="0.01" min={0} defaultValue={draw?.installCost ?? ""} placeholder="0" className={`${input} block w-32`} /></label>
            <label className="text-xs text-slate-600">Turf roll price ($ per sq ft bought)<input name="drawRollPrice" type="number" step="0.01" min={0} defaultValue={price ?? ""} className={`${input} block w-36`} /></label>
            <input type="hidden" name="priceWas" value={price ?? ""} />
          </div>
          <p className="text-[11px] text-slate-500">{draw?.installPrice === undefined ? (installItem ? `Blank installed price uses ${installItem.name} ($${installItem.price.toFixed(2)}). ` : "Blank installed price means no labor is charged. ") : ""}The turf roll price is this item&apos;s Price. Example: a 20 × 20 area is 400 sq ft installed × the installed price + 600 sq ft of turf (two 15 × 20 rolls) × the roll price.</p>
        </div>}
        {rule === "overage" && <div className="space-y-2 rounded-lg border border-orange-200 bg-orange-50/60 p-3" data-testid="overage-prices">
          <p className="text-xs font-semibold text-orange-900">Installed + pallets pricing (one line on the quote, two rates)</p>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-slate-600">Installed price (labor, $ per sq ft installed)<input name="drawInstallPrice" type="number" step="0.01" min={0} defaultValue={draw?.installPrice ?? ""} placeholder="auto" className={`${input} block w-40`} /></label>
            <label className="text-xs text-slate-600">Install cost ($ per sq ft)<input name="drawInstallCost" type="number" step="0.01" min={0} defaultValue={draw?.installCost ?? ""} placeholder="0" className={`${input} block w-32`} /></label>
            <label className="text-xs text-slate-600">Product price ($ per sq ft)<input name="drawRollPrice" type="number" step="0.01" min={0} defaultValue={price ?? ""} className={`${input} block w-32`} /></label>
            <label className="text-xs text-slate-600">Comes in pallets of<select name="drawPallet" defaultValue={draw?.pallet ? String(draw.pallet) : ""} className={`${input} block w-40`} data-testid="pallet-size">
              <option value="">No pallets (by the sq ft)</option>
              {[...new Set([...PALLET_SIZES, ...(draw?.pallet ? [draw.pallet] : [])])].map((n) => <option key={n} value={n}>{n} sq ft pallet</option>)}</select></label>
            <input type="hidden" name="priceWas" value={price ?? ""} />
          </div>
          <p className="text-[11px] text-slate-500">The customer pays labor on the installed area, and the product rounded up to whole pallets. Example: 100 sq ft of pavers on 120 sq ft pallets is 100 sq ft × the installed price + 120 sq ft × the product price. Blank installed price uses the installation item for the same type (e.g. Paver installation) when it&apos;s on the area or in the price book.</p>
        </div>}
        {rule === "blocks" && <div className="space-y-2 rounded-lg border border-stone-300 bg-stone-50 p-3" data-testid="block-prices">
          <p className="text-xs font-semibold text-stone-900">Block wall pricing (one line on the quote: blocks bought)</p>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-slate-600">Block length (in)<input name="drawBlockL" type="number" step="any" min={1} max={120} defaultValue={draw?.blockL ?? BLOCK_L_IN} className={`${input} block w-24`} /></label>
            <label className="text-xs text-slate-600">Block height (in, one layer)<input name="drawBlockH" type="number" step="any" min={1} max={48} defaultValue={draw?.blockH ?? BLOCK_H_IN} className={`${input} block w-28`} /></label>
            <label className="text-xs text-slate-600">Block price ($ each)<input name="drawRollPrice" type="number" step="0.01" min={0} defaultValue={price ?? ""} className={`${input} block w-28`} /></label>
            <input type="hidden" name="priceWas" value={price ?? ""} />
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-slate-600">Labor price ($ per block laid = per ft per layer)<input name="drawInstallPrice" type="number" step="0.01" min={0} defaultValue={draw?.installPrice ?? ""} placeholder={wallInstall ? String(wallInstall.price) : "0"} className={`${input} block w-40`} /></label>
            <label className="text-xs text-slate-600">Labor cost ($ per block)<input name="drawInstallCost" type="number" step="0.01" min={0} defaultValue={draw?.installCost ?? ""} placeholder="0" className={`${input} block w-32`} /></label>
          </div>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-slate-600">Footing price ($ per ft of wall)<input name="drawFootPrice" type="number" step="0.01" min={0} defaultValue={draw?.footPrice ?? ""} placeholder="0" className={`${input} block w-36`} data-testid="foot-price" /></label>
            <label className="text-xs text-slate-600">Footing cost ($ per ft)<input name="drawFootCost" type="number" step="0.01" min={0} defaultValue={draw?.footCost ?? ""} placeholder="0" className={`${input} block w-32`} /></label>
          </div>
          <p className="text-[11px] text-slate-500">{draw?.installPrice === undefined ? (wallInstall ? `Blank labor price uses ${wallInstall.name} ($${wallInstall.price.toFixed(2)} per block). ` : "Blank labor price means no labor is charged. ") : ""}The rep draws the wall and picks its height. Example with 12&quot; × 4&quot; blocks: a 20 ft wall 2 ft tall is 6 layers = 120 blocks laid; +5% waste = 126 blocks bought. The customer pays 126 × the block price + 120 × labor + 20 ft × footing. The purchase order orders the 126 blocks.</p>
        </div>}
        {(unit === "LINFT" || rule === "blocks") && (() => {
          const offered = !!stoneOf({ ...p, draw: draw ?? null });
          return <div className="space-y-2 rounded-lg border border-stone-300 bg-stone-50 p-3" data-testid="stone-prices">
            <label className="flex items-center gap-2 text-xs font-semibold text-stone-900">
              <input type="checkbox" name="drawStone" defaultChecked={offered} className="h-4 w-4" data-testid="stone-offer" />
              Offer stacked stone facing on this wall (its own quote line, per sq ft of facing)</label>
            <div className="flex flex-wrap gap-3">
              <label className="text-xs text-slate-600">Stone price ($ per sq ft)<input name="drawStonePrice" type="number" step="0.01" min={0} defaultValue={draw?.stonePrice ?? ""} placeholder={String(STONE_PRICE_DEFAULT)} className={`${input} block w-32`} data-testid="stone-price" /></label>
              <label className="text-xs text-slate-600">Stone cost ($ per sq ft)<input name="drawStoneCost" type="number" step="0.01" min={0} defaultValue={draw?.stoneCost ?? ""} placeholder="0" className={`${input} block w-32`} /></label>
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="text-xs text-slate-600">Travertine cap price ($ per ft, install + material)<input name="drawCapPrice" type="number" step="0.01" min={0} defaultValue={draw?.capPrice ?? ""} placeholder={String(CAP_PRICE_DEFAULT)} className={`${input} block w-40`} data-testid="cap-price" /></label>
              <label className="text-xs text-slate-600">Cap cost ($ per ft)<input name="drawCapCost" type="number" step="0.01" min={0} defaultValue={draw?.capCost ?? ""} placeholder="0" className={`${input} block w-32`} /></label>
            </div>
            <p className="text-[11px] text-slate-500">The rep turns stone on per wall, picks one side or both, the wall height and the colour (the BBQ builder&apos;s stacked stone colours). Example: a 20 ft wall 3 ft tall with stone on both sides is 120 sq ft (faces only, not the top or ends). A travertine cap (12&quot; × 12&quot;) is per ft of wall (20 ft = 20 caps), its own quote line; blank price = ${CAP_PRICE_DEFAULT}/ft. Blank price = ${STONE_PRICE_DEFAULT}/sq ft. On by itself for items named CMU or masonry.</p>
          </div>;
        })()}
        {(rule === "fill" || (rule === "auto" && autoFill)) && <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50/60 p-3" data-testid="fill-fields">
          <p className="text-xs font-semibold text-amber-900">Fill dirt by the ton</p>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-slate-600">Tons per cubic yard<input name="drawTonsPerYd" type="number" step="any" min={0.1} max={5} defaultValue={draw?.tonsPerYd ?? ""} placeholder={String(FILL_TONS_PER_YD)} className={`${input} block w-28`} data-testid="tons-per-yd" /></label>
            <label className="text-xs text-slate-600">Height if the rep doesn&apos;t set one (inches)<input name="drawFillIn" type="number" step="any" min={1} max={120} defaultValue={draw?.fillIn ?? ""} placeholder={String(FILL_IN_DEFAULT)} className={`${input} block w-28`} /></label>
          </div>
          <p className="text-[11px] text-slate-500">Set the item&apos;s unit to Each so its price and cost are per ton. The rep fills the area (a planter) and sets its ⬆ Fill height. Example: 10 × 12 ft planter filled 18&quot; high = 120 sq ft × 1.5 ft = 180 cu ft = 6.7 cu yd × {draw?.tonsPerYd ?? FILL_TONS_PER_YD} = {(Math.round(((120 * 1.5) / 27) * (draw?.tonsPerYd ?? FILL_TONS_PER_YD) * 10) / 10)} tons, rounded up to {Math.ceil(((120 * 1.5) / 27) * (draw?.tonsPerYd ?? FILL_TONS_PER_YD) - 1e-6)} tons on the quote and the purchase order. Dirt settles, so add a waste % below if you want extra.</p>
        </div>}
        {rule === "rolls" && <div className="flex flex-wrap gap-3">
          <label className="text-xs text-slate-600">Roll width (ft)<input name="drawRollW" type="number" step="any" min={1} max={50} defaultValue={draw?.rollW ?? ROLL_WIDTH_FT} className={`${input} block w-24`} /></label>
          <label className="text-xs text-slate-600">Longest roll (ft)<input name="drawRollMax" type="number" step="any" min={5} max={500} defaultValue={draw?.rollMax ?? ROLL_MAX_FT} className={`${input} block w-24`} /></label>
          <p className="basis-full text-[11px] text-slate-400">Rolls are cut to the whole foot and all run the same way. Labor comes from the turf installation item.</p>
        </div>}
        {rule === "per" && <div className="flex flex-wrap items-end gap-2 text-sm text-slate-700">
          <span className="pb-2">1</span>
          <label className="text-xs text-slate-600">Unit<input name="drawPerUnit" defaultValue={draw?.perUnit ?? ""} placeholder="ton, pallet, bag" className={`${input} block w-28`} /></label>
          <span className="pb-2">for every</span>
          <label className="text-xs text-slate-600">{unitWord}<input name="drawPer" type="number" step="any" min={0.01} required defaultValue={draw?.per ?? ""} placeholder="110" className={`${input} block w-24`} /></label>
          <label className="text-xs text-slate-600">Rounding<select name="drawPerRound" defaultValue={draw?.perRound ?? "up"} className={`${input} block`}><option value="up">Round up</option><option value="nearest">Nearest</option><option value="down">Round down</option></select></label>
          <p className="basis-full text-[11px] text-slate-400">Every shape on the quote is added up first, then rounded once. Set the item&apos;s unit to Each so the price is per {draw?.perUnit || "unit"}.</p>
        </div>}
        {rule !== "rolls" && rule !== "overage" && <div className="flex flex-wrap gap-3">
          <label className="text-xs text-slate-600">Extra for cuts and waste (%)<input name="drawWaste" type="number" step="any" min={0} max={100} defaultValue={draw?.waste ?? ""} placeholder="0" className={`${input} block w-28`} /></label>
          <label className="text-xs text-slate-600">Minimum quantity<input name="drawMin" type="number" step="any" min={0} defaultValue={draw?.min ?? ""} placeholder="none" className={`${input} block w-28`} /></label>
        </div>}
      </div>
      <datalist id="dt-sections">{sections.map((x) => <option key={x} value={x} />)}</datalist>
    </fieldset>
  );
}
