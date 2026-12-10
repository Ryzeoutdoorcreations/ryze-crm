import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";

async function save(formData: FormData) {
  "use server";
  const { user } = await requireAccess("settings", "edit");
  const terms = String(formData.get("terms") ?? "").trim();
  const percent = Math.min(Math.max(Number(formData.get("depositPercent")) || 0, 0), 100);
  const cashPercent = Math.min(Math.max(Number(formData.get("cashDepositPercent")) || 0, 0), 100);
  await setSetting("contracts.cashDepositPercent", cashPercent, user.id);
  if (terms) await setSetting("contracts.terms", terms, user.id);
  await setSetting("contracts.depositPercent", percent, user.id);
  await setSetting("financing.otherLenders", String(formData.get("otherLenders") ?? "").split("\n").map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== "goodleap").join("\n"), user.id);
  if (formData.has("maxRaisePercent")) await setSetting("quotes.maxRaisePercent", Math.min(Math.max(Number(formData.get("maxRaisePercent")) || 0, 0), 100), user.id);
  for (const k of ["address", "phone", "roc"] as const) await setSetting(`company.${k}`, String(formData.get(k) ?? "").trim(), user.id);
  await audit(user.id, "setting", "contracts", "update", { depositPercent: percent, termsLength: terms.length });
  revalidatePath("/settings/contracts");
}

export default async function ContractSettings() {
  await requireAccess("settings", "edit");
  const [terms, percent, cashPercent, address, phone, roc, lenders] = await Promise.all([getSetting("contracts.terms"), getSetting("contracts.depositPercent"), getSetting("contracts.cashDepositPercent"),
    getSetting("company.address"), getSetting("company.phone"), getSetting("company.roc"), getSetting("financing.otherLenders")]);
  const maxRaise = await getSetting("quotes.maxRaisePercent");
  return (
    <form action={save} className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Contract terms</h1>
      <p className="text-sm text-slate-600">These terms are copied into each new contract when it&apos;s created. Contracts already made keep the terms they were made with.</p>
      {terms.includes("placeholder") && <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">These are placeholder terms. Paste in Ryze&apos;s real contract language (ideally reviewed by your attorney) before sending contracts to customers.</p>}
      <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <legend className="px-1 text-sm font-semibold text-slate-900">Company info on every proposal</legend>
        <p className="text-xs text-slate-500">Shown in the header of every customer proposal. Leave one blank to hide it.</p>
        <label className="block text-sm font-medium">Office address<input name="address" defaultValue={address} className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5" /></label>
        <div className="flex flex-wrap gap-4">
          <label className="block text-sm font-medium">Office phone<input name="phone" defaultValue={phone} className="mt-1 block w-48 rounded-md border border-slate-300 px-2 py-1.5" /></label>
          <label className="block text-sm font-medium">ROC license #<input name="roc" defaultValue={roc} className="mt-1 block w-40 rounded-md border border-slate-300 px-2 py-1.5" /></label>
        </div>
      </fieldset>
      <fieldset className="space-y-2 rounded-xl border border-slate-200 bg-white p-4" data-testid="raise-setting">
        <legend className="px-1 text-sm font-semibold text-slate-900">Price raise on quotes</legend>
        <p className="text-xs text-slate-500">Reps can raise every price on a quote by a percent (the Price raise card on the quote). Customers only see the higher prices. The rep earns commission on the raised price, and the 15% discount limit is measured from the price before the raise. 0 hides the card.</p>
        <label className="block text-sm font-medium">Most a rep can raise a quote by (%)
          <input name="maxRaisePercent" type="number" min={0} max={100} step="1" inputMode="decimal" defaultValue={maxRaise} className="mt-1 block w-28 rounded-md border border-slate-300 px-2 py-1.5" /></label>
      </fieldset>
      <div className="flex flex-wrap gap-6">
        <label className="block text-sm font-medium">Deposit when paying by card or check (% of contract price)
          <input name="cashDepositPercent" type="number" min={0} max={100} step="0.5" defaultValue={cashPercent} className="mt-1 block w-28 rounded-md border border-slate-300 px-2 py-1.5" /></label>
        <label className="block text-sm font-medium">Deposit when financing with GoodLeap (% of contract price)
          <input name="depositPercent" type="number" min={0} max={100} step="0.5" defaultValue={percent} className="mt-1 block w-28 rounded-md border border-slate-300 px-2 py-1.5" /></label>
      </div>
      <label className="block text-sm font-medium">Other financing companies (one per line)
        <span className="block text-xs font-normal text-slate-500">When GoodLeap doesn&apos;t approve a customer, the rep can switch the deal to cash or try one of these. They use the same deposit as GoodLeap.</span>
        <textarea name="otherLenders" rows={3} defaultValue={lenders} placeholder={"e.g. Service Finance\nHearth"} className="mt-1 block w-full max-w-md rounded-md border border-slate-300 px-3 py-2 text-sm" /></label>
      <label className="block text-sm font-medium">Terms and conditions
        <textarea name="terms" rows={22} defaultValue={terms} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs" /></label>
      <button className="rounded-md bg-violet-700 text-white px-4 py-2 text-sm font-medium">Save</button>
    </form>
  );
}
