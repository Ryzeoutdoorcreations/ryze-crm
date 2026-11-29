import { UNITS, warrantyConfig } from "@/lib/warranty";
import { requireWarrantyAdmin, saveWarrantyAction } from "@/app/(app)/service/actions";

const input = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-base sm:text-sm";

export default async function WarrantySettingsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await requireWarrantyAdmin();
  const sp = await searchParams;
  const cfg = await warrantyConfig();
  const Row = ({ t }: { t?: (typeof cfg.terms)[number] }) => (
    <li className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="key" value={t?.key ?? ""} />
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <label className="text-xs text-slate-600">{t ? "Product" : "Add a product"}<input name="label" defaultValue={t?.label} placeholder="e.g. Irrigation" className={`${input} font-medium`} /></label>
        <label className="text-xs text-slate-600">Length<input name="amount" type="number" min={0} defaultValue={t && t.unit !== "lifetime" ? t.amount : ""} placeholder="—" className={`${input} sm:w-24`} /></label>
        <label className="text-xs text-slate-600">&nbsp;<select name="unit" defaultValue={t?.unit ?? "years"} className={`${input} sm:w-32`}>
          {Object.entries(UNITS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      </div>
      <label className="block text-xs text-slate-600">Words that match it on a quote or job (comma separated)<input name="keywords" defaultValue={t?.keywords} placeholder="e.g. irrigation, drip, sprinkler" className={input} /></label>
      {t && <label className="flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" name="remove" value={t.key} className="accent-red-600" />Remove this product</label>}
    </li>
  );
  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Warranty</h1>
        <p className="text-sm text-slate-600">How long each product is covered, counted from the day the job is completed. When a service call is opened, RyzeOS reads the project&apos;s quote, finds these products by their words, and shows whether the warranty is still good. A line takes the first product that matches, so keep broad ones (like Hardscape) at the bottom.</p>
      </div>
      {sp.ok && <p className="rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-900">{sp.ok}</p>}
      <form action={saveWarrantyAction} className="space-y-4">
        <ol className="space-y-2">
          {cfg.terms.map((t) => <Row key={t.key} t={t} />)}
          <Row />
        </ol>
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <label className="block text-xs text-slate-600">Never covered (shown on every service call)<textarea name="exclusions" rows={2} defaultValue={cfg.exclusions} className={input} /></label>
          <label className="block text-xs text-slate-600">Assessment fee when it isn&apos;t covered ($, plus labor and materials)<input name="assessmentFee" inputMode="decimal" defaultValue={cfg.assessmentFee} className={`${input} sm:w-32`} /></label>
        </div>
        <button className="rounded-lg bg-violet-700 px-5 py-2.5 font-medium text-white">Save warranty settings</button>
      </form>
    </div>
  );
}
