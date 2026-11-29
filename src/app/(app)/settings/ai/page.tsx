import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings";
import { DEEP_MODEL, monthSpend, monthStart, QUICK_MODEL } from "@/lib/ai/assistant";

async function save(formData: FormData) {
  "use server";
  const { user } = await requireAccess("settings", "edit");
  const budget = Math.min(Math.max(Math.round(Number(formData.get("budget")) || 0), 0), 5000);
  const enabled = formData.get("enabled") === "on" ? 1 : 0;
  await setSetting("ai.monthlyBudget", budget, user.id);
  await setSetting("ai.enabled", enabled, user.id);
  await audit(user.id, "setting", "ai", "update", { budget, enabled });
  revalidatePath("/settings/ai");
}

const usd = (n: number) => `$${n.toFixed(n < 10 ? 2 : 0)}`;

export default async function AiSettings() {
  await requireAccess("settings", "edit");
  const from = monthStart();
  const [enabled, budget, spent, byUser, byModel] = await Promise.all([
    getSetting("ai.enabled"), getSetting("ai.monthlyBudget"), monthSpend(),
    db.aiUsage.groupBy({ by: ["userId"], where: { createdAt: { gte: from } }, _count: { _all: true }, _sum: { costMicros: true }, orderBy: { _sum: { costMicros: "desc" } } }),
    db.aiUsage.groupBy({ by: ["model"], where: { createdAt: { gte: from } }, _count: { _all: true }, _sum: { costMicros: true } }),
  ]);
  const ids = byUser.map((u) => u.userId).filter((x): x is string => !!x);
  const names = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const keySet = !!process.env.ANTHROPIC_API_KEY;
  const questions = byUser.reduce((a, u) => a + u._count._all, 0);
  const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 100;
  const quick = byModel.filter((x) => x.model.startsWith(QUICK_MODEL)).reduce((a, x) => ({ n: a.n + x._count._all, c: a.c + (x._sum.costMicros ?? 0) / 1e6 }), { n: 0, c: 0 });
  const deep = { n: questions - quick.n, c: Math.max(spent - quick.c, 0) };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">AI assistant</h1>
      <p className="text-sm text-slate-600">Ryze AI answers the team&apos;s questions about the CRM (✨ Ask AI at the top of every screen). It only sees what each person&apos;s role can see, and it can&apos;t change anything. Quick lookups use Claude Haiku; harder questions use Claude Sonnet automatically.</p>

      {!keySet && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">Not set up yet: add the Anthropic API key</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Go to <a className="underline" href="https://console.anthropic.com" target="_blank" rel="noreferrer">console.anthropic.com</a> and sign up or log in.</li>
            <li>Click <b>Billing</b>, add a card and buy some credit (for example $25). Turn on auto-reload if you want.</li>
            <li>Click <b>API keys</b>, then <b>Create key</b>. Name it &quot;RyzeOS&quot; and copy the key (it starts with sk-ant-). You only see it once.</li>
            <li>In Netlify, open the RyzeOS site, then <b>Site configuration</b>, then <b>Environment variables</b>, then <b>Add a variable</b>.</li>
            <li>Key: <code className="rounded bg-white px-1">ANTHROPIC_API_KEY</code>. Value: paste the key. Keep &quot;Same value for all deploy contexts&quot;. Click <b>Create variable</b>.</li>
            <li>Go to <b>Deploys</b>, then <b>Trigger deploy</b>, then <b>Deploy site</b>. When it finishes, come back here.</li>
          </ol>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Spent this month</p><p className="text-2xl font-bold">{usd(spent)}</p><p className="text-xs text-slate-500">of {usd(budget)} limit</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Questions this month</p><p className="text-2xl font-bold">{questions.toLocaleString()}</p><p className="text-xs text-slate-500">{!questions ? "none yet" : spent / questions < 0.01 ? "less than 1¢ each" : `about ${usd(spent / questions)} each`}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Quick / deep answers</p><p className="text-2xl font-bold">{quick.n} / {deep.n}</p><p className="text-xs text-slate-500">{usd(quick.c)} Haiku · {usd(deep.c)} Sonnet</p></div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-violet-600"}`} style={{ width: `${pct}%` }} /></div>

      <form action={save} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" name="enabled" defaultChecked={!!enabled} className="h-5 w-5" /> Assistant on for the team</label>
        <label className="block text-sm font-medium">Monthly spending limit (dollars)
          <input name="budget" type="number" min={0} max={5000} step={1} defaultValue={budget} className="mt-1 block w-32 rounded-md border border-slate-300 px-2 py-1.5" />
          <span className="mt-1 block text-xs font-normal text-slate-500">When this month&apos;s spend reaches the limit, the assistant pauses until the 1st (Arizona time). Each person can ask up to 60 questions an hour.</span></label>
        <p className="text-xs text-slate-500">To turn it off for one role, use Settings, then Roles &amp; permissions (&quot;AI assistant&quot;).</p>
        <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
      </form>

      {byUser.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-2 font-semibold text-slate-800">By person, this month</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {byUser.map((u) => (
              <li key={u.userId ?? "gone"} className="flex justify-between px-4 py-2"><span>{(u.userId && names.get(u.userId)) ?? "Removed user"}</span>
                <span className="text-slate-600">{u._count._all} question{u._count._all === 1 ? "" : "s"} · {usd((u._sum.costMicros ?? 0) / 1e6)}</span></li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-slate-400">Models: {QUICK_MODEL} and {DEEP_MODEL}. Costs here are estimates from Anthropic&apos;s list prices; your Anthropic bill is the final word. The questions themselves aren&apos;t saved.</p>
    </div>
  );
}
