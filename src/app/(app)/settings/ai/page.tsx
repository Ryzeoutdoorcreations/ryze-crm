import { rendersReady } from "@/lib/drawing-renders";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings";
import { DEEP_MODEL, monthSpend, monthStart, QUICK_MODEL } from "@/lib/ai/assistant";
import { VoiceTest } from "@/components/voice-test";
import { ELEVEN_MODELS, elevenReady, elevenUsage, elevenVoices, SPEEDS } from "@/lib/ai/voice";

async function save(formData: FormData) {
  "use server";
  const { user } = await requireAccess("settings", "edit");
  const budget = Math.min(Math.max(Math.round(Number(formData.get("budget")) || 0), 0), 5000);
  const enabled = formData.get("enabled") === "on" ? 1 : 0;
  await setSetting("ai.monthlyBudget", budget, user.id);
  await setSetting("ai.enabled", enabled, user.id);
  if (formData.has("elevenVoice")) await setSetting("ai.elevenVoice", String(formData.get("elevenVoice") ?? "").slice(0, 64), user.id);
  const model = String(formData.get("elevenModel") ?? "");
  if ((ELEVEN_MODELS as readonly { id: string }[]).some((m) => m.id === model)) await setSetting("ai.elevenModel", model, user.id);
  const speed = Number(formData.get("speed"));
  if ((SPEEDS as readonly number[]).includes(speed)) await setSetting("ai.voiceSpeed", speed, user.id);
  await audit(user.id, "setting", "ai", "update", { budget, enabled });
  revalidatePath("/settings/ai");
}

const usd = (n: number) => `$${n.toFixed(n < 10 ? 2 : 0)}`;
const money = (n: number, cur: string) => (cur === "USD" ? `$${n.toFixed(2)}` : `${n.toFixed(2)} ${cur}`);
const day = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", month: "short", day: "numeric" }) : "");
const plan = (t: string) => t.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export default async function AiSettings() {
  await requireAccess("settings", "edit");
  const from = monthStart();
  const [enabled, budget, spent, byUser, asked, byModel, elevenVoice, elevenModel, speed, elevenList, usage, ourVoice] = await Promise.all([
    getSetting("ai.enabled"), getSetting("ai.monthlyBudget"), monthSpend(),
    db.aiUsage.groupBy({ by: ["userId"], where: { createdAt: { gte: from } }, _sum: { costMicros: true }, orderBy: { _sum: { costMicros: "desc" } } }),
    db.aiUsage.groupBy({ by: ["userId"], where: { createdAt: { gte: from }, NOT: [{ model: { startsWith: "tts:" } }, { model: { startsWith: "img:" } }] }, _count: { _all: true } }),
    db.aiUsage.groupBy({ by: ["model"], where: { createdAt: { gte: from } }, _count: { _all: true }, _sum: { costMicros: true } }),
    getSetting("ai.elevenVoice"), getSetting("ai.elevenModel"), getSetting("ai.voiceSpeed"),
    elevenReady() ? elevenVoices() : Promise.resolve(null),
    elevenReady() ? elevenUsage() : Promise.resolve(null),
    // RyzeOS's own count of what it sent to ElevenLabs this month (inputTokens holds the characters for voice clips).
    db.aiUsage.aggregate({ where: { createdAt: { gte: from }, model: { startsWith: "tts:eleven" } }, _sum: { inputTokens: true, costMicros: true }, _count: { _all: true } }),
  ]);
  const eleven = elevenReady();
  const ids = byUser.map((u) => u.userId).filter((x): x is string => !!x);
  const names = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const keySet = !!process.env.ANTHROPIC_API_KEY;
  const askedBy = new Map(asked.map((a) => [a.userId, a._count._all]));
  const questions = asked.reduce((a, u) => a + u._count._all, 0);
  const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 100;
  const quick = byModel.filter((x) => x.model.startsWith(QUICK_MODEL)).reduce((a, x) => ({ n: a.n + x._count._all, c: a.c + (x._sum.costMicros ?? 0) / 1e6 }), { n: 0, c: 0 });
  const tts = byModel.filter((x) => x.model.startsWith("tts:")).reduce((a, x) => ({ n: a.n + x._count._all, c: a.c + (x._sum.costMicros ?? 0) / 1e6 }), { n: 0, c: 0 });
  const pics = byModel.filter((x) => x.model.startsWith("img:")).reduce((a, x) => ({ n: a.n + x._count._all, c: a.c + (x._sum.costMicros ?? 0) / 1e6 }), { n: 0, c: 0 });
  const deep = { n: questions - quick.n, c: Math.max(spent - quick.c - tts.c - pics.c, 0) };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">AI assistant</h1>
      <p className="text-sm text-slate-600">Onyx answers the team&apos;s questions about the CRM (tap the Onyx circle in the middle of the bottom bar). It only sees what each person&apos;s role can see, and it can&apos;t change anything. Quick lookups use Claude Haiku; harder questions use Claude Sonnet automatically.</p>
      <Link href="/academy/manage/onyx" className="flex items-center gap-3 rounded-2xl border border-violet-300 bg-violet-50 p-4 text-violet-950"><span className="text-2xl" aria-hidden>🧠</span><span className="flex-1"><b className="block">Teach Onyx</b><span className="text-sm">What Onyx knows about turf, pavers, gravel and the industry, and questions it couldn&apos;t answer.</span></span><span aria-hidden>›</span></Link>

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

      {!eleven && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Turn on the Onyx voice (ElevenLabs)</p>
          <p className="mt-2">ElevenLabs has very lifelike voices (hundreds to pick from) and a speed setting. About $0.04 per 1,000 characters on its fast model, roughly 5¢ per minute of talking, counted in the monthly limit below.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Go to <a className="text-violet-700 underline" href="https://elevenlabs.io" target="_blank" rel="noreferrer">elevenlabs.io</a> and sign up. A paid plan (Starter $6/month or Creator $22/month) includes more characters each month.</li>
            <li>Optional: open <b>Voices</b>, browse the <b>Voice Library</b>, and click <b>Add to my voices</b> on any you like. Those show up here.</li>
            <li>Click your profile (bottom left), then <b>API Keys</b>, then <b>Create API key</b>. Name it &quot;RyzeOS&quot; and copy it.</li>
            <li>In Netlify: <b>Site configuration</b>, then <b>Environment variables</b>, then <b>Add a variable</b>. Key: <code className="rounded bg-slate-100 px-1">ELEVENLABS_API_KEY</code>, value: the key. Click <b>Create variable</b>.</li>
            <li>Go to <b>Deploys</b>, then <b>Trigger deploy</b>, then <b>Deploy site</b>. Then come back here, pick a voice, and Save.</li>
          </ol>
          <p className="mt-2 text-xs text-slate-500">Until then, phones read answers with their own built-in voice.</p>
        </div>
      )}

      {!rendersReady() && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700" data-testid="gemini-setup">
          <p className="font-semibold text-slate-900">Turn on realistic design pictures (Google)</p>
          <p className="mt-2">Lets reps turn a finished 3D yard design into photo-like pictures (3D view › ✨ Make it realistic). Google charges about 5¢ a picture, so about 11¢ for the 3D view and top view together, counted in the monthly limit below.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Go to <a className="text-violet-700 underline" href="https://aistudio.google.com/api-keys" target="_blank" rel="noreferrer">aistudio.google.com</a> and sign in with Ryze&apos;s Google account.</li>
            <li>Click <b>Create API key</b>, name it &quot;RyzeOS&quot;, and copy it.</li>
            <li>Turn on billing for that key (<b>Set up billing</b> next to it) and add a card. The picture maker has no free plan.</li>
            <li>In Netlify: <b>Site configuration</b>, then <b>Environment variables</b>, then <b>Add a variable</b>. Key: <code className="rounded bg-slate-100 px-1">GEMINI_API_KEY</code>, value: the key. Click <b>Create variable</b>.</li>
            <li>Go to <b>Deploys</b>, then <b>Trigger deploy</b>, then <b>Deploy site</b>.</li>
          </ol>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Spent this month</p><p className="text-2xl font-bold">{usd(spent)}</p><p className="text-xs text-slate-500">of {usd(budget)} limit</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Questions this month</p><p className="text-2xl font-bold">{questions.toLocaleString()}</p><p className="text-xs text-slate-500">{!questions ? "none yet" : (spent - pics.c) / questions < 0.01 ? "less than 1¢ each" : `about ${usd((spent - pics.c) / questions)} each`}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Quick / deep answers</p><p className="text-2xl font-bold">{quick.n} / {deep.n}</p><p className="text-xs text-slate-500">{usd(quick.c)} Haiku · {usd(deep.c)} Sonnet{tts.n ? ` · ${usd(tts.c)} voice (${tts.n} voice clips)` : ""}{pics.n ? ` · ${usd(pics.c)} realistic pictures (${pics.n})` : ""}</p></div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-violet-600"}`} style={{ width: `${pct}%` }} /></div>

      {usage && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold text-slate-900">Onyx voice usage (ElevenLabs)</h2>
            <a className="text-sm text-violet-700 underline" href="https://elevenlabs.io/app/subscription" target="_blank" rel="noreferrer">Open ElevenLabs billing</a>
          </div>
          {"error" in usage ? (
            usage.error === "permission" ? (
              <div className="space-y-1 text-sm text-slate-700">
                <p>The ElevenLabs key RyzeOS uses isn&apos;t allowed to read your plan and usage yet. To fix it:</p>
                <ol className="list-decimal space-y-1 pl-5">
                  <li>On <a className="text-violet-700 underline" href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noreferrer">elevenlabs.io, API Keys</a>, click the &quot;RyzeOS&quot; key.</li>
                  <li>Under permissions, set <b>User</b> to <b>Read</b> and save. Then reload this page.</li>
                </ol>
              </div>
            ) : <p className="text-sm text-red-700">Couldn&apos;t load your ElevenLabs usage: {usage.error}</p>
          ) : (() => {
            const left = Math.max(usage.limit - usage.used, 0);
            const p = usage.limit ? Math.min(100, Math.round((usage.used / usage.limit) * 100)) : 0;
            return (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Plan</p><p className="text-xl font-bold">{plan(usage.tier)}</p>
                    <p className="text-xs text-slate-500">{usage.nextBill ? `Next bill ${money(usage.nextBill.cents / 100, usage.currency)}${usage.nextBill.at ? ` on ${day(usage.nextBill.at)}` : ""}` : usage.status ? `Status: ${usage.status.replace(/_/g, " ")}` : ""}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Credits used this period</p><p className="text-xl font-bold">{usage.used.toLocaleString()}</p>
                    <p className="text-xs text-slate-500">of {usage.limit.toLocaleString()} ({p}%){usage.resetsAt ? ` · resets ${day(usage.resetsAt)}` : ""}</p></div>
                  <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Extra charges so far</p><p className="text-xl font-bold">{money(usage.overage, usage.currency)}</p>
                    <p className="text-xs text-slate-500">{usage.overageOn ? "Use past the plan is billed extra" : "Voice stops at the plan limit (no extra charges)"}</p></div>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${p >= 90 ? "bg-red-500" : p >= 70 ? "bg-amber-500" : "bg-violet-600"}`} style={{ width: `${p}%` }} /></div>
                <p className="text-xs text-slate-500">{left.toLocaleString()} credits left. You pay the plan price each period however much you use, plus any extra charges. These numbers come straight from your ElevenLabs account, so they include anything else that uses it.</p>
              </>
            );
          })()}
          <p className="text-xs text-slate-500">RyzeOS sent {(ourVoice._sum.inputTokens ?? 0).toLocaleString()} characters to ElevenLabs this month in {ourVoice._count._all.toLocaleString()} voice clip{ourVoice._count._all === 1 ? "" : "s"} (about {usd((ourVoice._sum.costMicros ?? 0) / 1e6)} at pay-as-you-go prices, counted in the monthly limit above). The Fast model uses half a credit per character.</p>
        </div>
      )}

      {/* Keyed on the saved values: after Save, React resets the form, and without a fresh mount the dropdowns
          jumped back to their first option even though the new choice was saved (David 2026-12-05). */}
      <form key={JSON.stringify([enabled, budget, elevenVoice, elevenModel, speed])} action={save} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" name="enabled" defaultChecked={!!enabled} className="h-5 w-5" /> Assistant on for the team</label>
        <label className="block text-sm font-medium">Monthly spending limit (dollars)
          <input name="budget" type="number" min={0} max={5000} step={1} defaultValue={budget} className="mt-1 block w-32 rounded-md border border-slate-300 px-2 py-1.5" />
          <span className="mt-1 block text-xs font-normal text-slate-500">When this month&apos;s spend reaches the limit, the assistant pauses until the 1st (Arizona time). Each person can ask up to 60 questions an hour.</span></label>
        <p className="text-xs text-slate-500">To turn it off for one role, use Settings, then Roles &amp; permissions (&quot;AI assistant&quot;).</p>
        {eleven && (
          <div className="space-y-3 rounded-lg bg-slate-50 p-3">
            {elevenList && "error" in elevenList ? <p className="text-xs text-red-700">Couldn&apos;t load your ElevenLabs voices: {elevenList.error}</p> : (
              <label className="block text-sm font-medium">ElevenLabs voice
                <select name="elevenVoice" defaultValue={String(elevenVoice)} className="mt-1 block w-full max-w-sm rounded-md border border-slate-300 px-2 py-1.5">
                  <option value="">First voice on the account</option>
                  {(elevenList ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}{v.about ? ` (${v.about})` : ""}</option>)}
                </select>
                <span className="mt-1 block text-xs font-normal text-slate-500">To get more, add voices from the Voice Library on elevenlabs.io, then reload this page.</span></label>
            )}
            <label className="block text-sm font-medium">ElevenLabs quality
              <select name="elevenModel" defaultValue={String(elevenModel)} className="mt-1 block w-full max-w-sm rounded-md border border-slate-300 px-2 py-1.5">
                {ELEVEN_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select></label>
          </div>
        )}
        <label className="block text-sm font-medium">Speaking speed
          <select name="speed" defaultValue={String(speed)} className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5">
            {SPEEDS.map((x) => <option key={x} value={x}>{x === 1 ? "Normal (1×)" : x < 1 ? `Slower (${x}×)` : `Faster (${x}×)`}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">How fast Onyx talks when it reads answers aloud and in voice mode.</span></label>
        <button className="rounded-md bg-violet-700 px-4 py-2 text-sm font-medium text-white">Save</button>
      </form>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><VoiceTest /></div>

      {byUser.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <h2 className="border-b border-slate-100 px-4 py-2 font-semibold text-slate-800">By person, this month</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {byUser.map((u) => (
              <li key={u.userId ?? "gone"} className="flex justify-between px-4 py-2"><span>{(u.userId && names.get(u.userId)) ?? "Removed user"}</span>
                <span className="text-slate-600">{askedBy.get(u.userId) ?? 0} question{askedBy.get(u.userId) === 1 ? "" : "s"} · {usd((u._sum.costMicros ?? 0) / 1e6)}</span></li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-slate-400">Models: {QUICK_MODEL} and {DEEP_MODEL}; voice: ElevenLabs. Costs here are estimates from Anthropic&apos;s list prices; your Anthropic bill is the final word. The questions themselves aren&apos;t saved.</p>
    </div>
  );
}
