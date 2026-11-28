import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";

async function save(formData: FormData) {
  "use server";
  const { user } = await requireAccess("settings", "edit");
  const terms = String(formData.get("terms") ?? "").trim();
  const percent = Math.min(Math.max(Number(formData.get("depositPercent")) || 0, 0), 100);
  if (terms) await setSetting("contracts.terms", terms, user.id);
  await setSetting("contracts.depositPercent", percent, user.id);
  await audit(user.id, "setting", "contracts", "update", { depositPercent: percent, termsLength: terms.length });
  revalidatePath("/settings/contracts");
}

export default async function ContractSettings() {
  await requireAccess("settings", "edit");
  const [terms, percent] = await Promise.all([getSetting("contracts.terms"), getSetting("contracts.depositPercent")]);
  return (
    <form action={save} className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Contract terms</h1>
      <p className="text-sm text-slate-600">These terms are copied into each new contract when it&apos;s created. Contracts already made keep the terms they were made with.</p>
      {terms.includes("placeholder") && <p className="rounded-md bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">These are placeholder terms. Paste in Ryze&apos;s real contract language (ideally reviewed by your attorney) before sending contracts to customers.</p>}
      <label className="block text-sm font-medium">Suggested deposit (% of contract price)
        <input name="depositPercent" type="number" min={0} max={100} step="0.5" defaultValue={percent} className="mt-1 block w-28 rounded-md border border-slate-300 px-2 py-1.5" /></label>
      <label className="block text-sm font-medium">Terms and conditions
        <textarea name="terms" rows={22} defaultValue={terms} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs" /></label>
      <button className="rounded-md bg-violet-700 text-white px-4 py-2 text-sm font-medium">Save</button>
    </form>
  );
}
