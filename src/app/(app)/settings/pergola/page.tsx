import { getSetting } from "@/lib/settings";
import { pergolaCosts, pergolaPrices } from "@/lib/pergola";
import { parseColors, parseList } from "@/lib/pergola-design";
import { requirePriceBookAdmin } from "../price-book/actions";
import { savePergolaChoicesAction } from "./actions";

export const dynamic = "force-dynamic";
const area = "block w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-base sm:text-sm";

/** The choices in the 3D pergola designer: colors for posts, rafters and ceiling, and the fan and light options. */
export default async function PergolaSettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await requirePriceBookAdmin();
  const sp = await searchParams;
  const [post, rafter, cover, ceiling, fans, lights] = await Promise.all([getSetting("pergola.postColors"), getSetting("pergola.rafterColors"),
    getSetting("pergola.coverColors"), getSetting("pergola.ceilingColors"), getSetting("pergola.fans"), getSetting("pergola.lights")]);
  const [price, cost] = await Promise.all([pergolaPrices(), pergolaCosts()]);
  const priceRows: [keyof typeof price, string, string][] = [["perSqft", "Pergola, per sq ft of roof", "Solid and lattice tops"], ["attached", "Attached to the house", "Added once"],
    ["post", "Each post", ""], ["fan", "Each fan", "Standard outdoor fan, wiring in the pergola only"], ["light", "Each light", "Wiring in the pergola only"],
    ["privacyPerSqft", "Privacy wall, per sq ft", "Post-to-post length × how far down it comes"], ["permit", "Permit (when the customer accepts)", "Depends on the city; the proposal says it's billed at cost once known"]];
  const colorBox = (name: string, label: string, value: string, hint: string) => (
    <label className="block space-y-1.5">
      <span className="block font-semibold text-slate-900">{label}</span>
      <span className="block text-xs text-slate-500">{hint}</span>
      <textarea name={name} defaultValue={value} rows={Math.max(4, value.split("\n").length + 1)} className={area} />
      <span className="flex flex-wrap gap-2 pt-1">{parseColors(value).map((c) => (
        <span key={c.name} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700">
          <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: c.hex }} />{c.name}</span>))}</span>
    </label>);
  const listBox = (name: string, label: string, value: string, hint: string) => (
    <label className="block space-y-1.5">
      <span className="block font-semibold text-slate-900">{label}</span>
      <span className="block text-xs text-slate-500">{hint}</span>
      <textarea name={name} defaultValue={value} rows={Math.max(3, parseList(value).length + 1)} className={area} />
    </label>);
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Pergola designer</h1>
        <p className="text-sm text-slate-600">The choices reps pick from in the 3D pergola designer on a quote. These are starter lists: replace them with Ryze&apos;s real colors and options.
          Colors are one per line as <b>Name | #hex</b> (the hex code is only for the 3D picture; get it from the manufacturer&apos;s color chart or any color picker).</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      <form action={savePergolaChoicesAction} className="space-y-5 rounded-xl border border-slate-200 bg-white p-4">
        {colorBox("postColors", "Main post colors", post, "Posts and beams.")}
        {colorBox("rafterColors", "Rafter colors", rafter, "Rafters and lattice slats.")}
        {colorBox("coverColors", "Top cover colors", cover, "The top of a solid roof, seen from above. Picked separately from the ceiling.")}
        {colorBox("ceilingColors", "Ceiling colors", ceiling, "The underside of a solid top.")}
        {listBox("fans", "Fan options", fans, "One per line. \"No fan\" is always offered. A name with 60 draws a bigger fan; a name with \"light\" adds a light kit.")}
        {listBox("lights", "Light options", lights, "One per line. \"No lights\" is always offered. Names with \"strip\" run along the beams, names with \"string\" hang across; anything else is placed one by one.")}
        <fieldset className="space-y-2">
          <legend className="font-semibold text-slate-900">Prices and costs</legend>
          <p className="text-xs text-slate-500">The designer puts these on the quote by itself (section &quot;Pergola&quot;, plus the Accept/Decline permit choice). Lines update every time the design changes.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {priceRows.map(([k, label, hint]) => (
              <label key={k} className="block rounded-xl border border-slate-200 p-2.5">
                <span className="block text-sm font-medium text-slate-900">{label}</span>
                {hint && <span className="block text-xs text-slate-500">{hint}</span>}
                <span className="mt-1 grid grid-cols-2 gap-2">
                  <span className="block"><span className="block text-[11px] text-slate-500">Customer price</span>
                    <span className="flex items-center gap-1"><span className="text-slate-500">$</span>
                    <input name={`price.${k}`} defaultValue={price[k]} inputMode="decimal" className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-base sm:text-sm" /></span></span>
                  {k !== "permit" && <span className="block"><span className="block text-[11px] text-slate-500">Ryze cost</span>
                    <span className="flex items-center gap-1"><span className="text-slate-500">$</span>
                    <input name={`cost.${k}`} defaultValue={cost[k]} inputMode="decimal" className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-base sm:text-sm" /></span></span>}
                </span>
              </label>))}
          </div>
        </fieldset>
        <button className="rounded-lg bg-violet-700 px-5 py-2.5 text-sm font-semibold text-white">Save</button>
      </form>
      <section className="space-y-1 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
        <h2 className="font-semibold text-slate-900">How it works</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>A quote with a pergola line (the words in Settings, Gallery, Pergolas) shows a <b>Pergola design</b> card. The rep can&apos;t send or present it until the checklist is done: size, top style, post, rafter, top cover and ceiling colors, fan and lights, and where they go.</li>
          <li>Privacy walls (2×6 boards running left to right, post to post) are optional. Reps pick the sides and how far down from the top each one comes.</li>
          <li>The design fills the quote by itself: the pergola by the sq ft, attached charge, posts, fans, lights, privacy wall, and an Accept/Decline permit choice the client picks on the proposal. Don&apos;t edit those lines by hand; change the design instead.</li>
          <li>The client sees the 3D pergola on their proposal and can turn it around. Prices aren&apos;t part of the design.</li>
          <li>When the contract is signed, the design goes to the pergola installer&apos;s work order with a top-down plan of the fans and lights.</li>
        </ul>
      </section>
    </div>
  );
}
