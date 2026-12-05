import { revalidatePath } from "next/cache";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings";
import { DEEP_MODEL, monthSpend, monthStart, QUICK_MODEL } from "@/lib/ai/assistant";
import { VoiceTest } from "@/components/voice-test";
import { ELEVEN_MODELS, elevenReady, elevenVoices, GEMINI_TTS_MODEL, naturalVoiceReady, SPEEDS, VOICES } from "@/lib/ai/voice";

async function save(formData: FormData) {
  "use server";
  const { user } = await requireAccess("settings", "edit");
  const budget = Math.min(Math.max(Math.round(Number(formData.get("budget")) || 0), 0), 5000);
  const enabled = formData.get("enabled") === "on" ? 1 : 0;
  await setSetting("ai.monthlyBudget", budget, user.id);
  await setSetting("ai.enabled", enabled, user.id);
  const voice = String(formData.get("voice") ?? "");
  if ((VOICES as readonly string[]).includes(voice)) await setSetting("ai.voice", voice, user.id);
  await setSetting("ai.voiceStyle", String(formData.get("voiceStyle") ?? "").trim().slice(0, 500), user.id);
  const provider = String(formData.get("provider") ?? "");
  if (provider === "google" || provider === "elevenlabs") await setSetting("ai.voiceProvider", provider, user.id);
  if (formData.has("elevenVoice")) await setSetting("ai.elevenVoice", String(formData.get("elevenVoice") ?? "").slice(0, 64), user.id);
  const model = String(formData.get("elevenModel") ?? "");
  if ((ELEVEN_MODELS as readonly { id: string }[]).some((m) => m.id === model)) await setSetting("ai.elevenModel", model, user.id);
  const speed = Number(formData.get("speed"));
  if ((SPEEDS as readonly number[]).includes(speed)) await setSetting("ai.voiceSpeed", speed, user.id);
  await audit(user.id, "setting", "ai", "update", { budget, enabled });
  revalidatePath("/settings/ai");
}

const usd = (n: number) => `$${n.toFixed(n < 10 ? 2 : 0)}`;

export default async function AiSettings() {
  await requireAccess("settings", "edit");
  const from = monthStart();
  const [enabled, budget, voiceSetting, voiceStyle, spent, byUser, asked, byModel, provider, elevenVoice, elevenModel, speed, elevenList] = await Promise.all([
    getSetting("ai.enabled"), getSetting("ai.monthlyBudget"), getSetting("ai.voice"), getSetting("ai.voiceStyle"), monthSpend(),
    db.aiUsage.groupBy({ by: ["userId"], where: { createdAt: { gte: from } }, _sum: { costMicros: true }, orderBy: { _sum: { costMicros: "desc" } } }),
    db.aiUsage.groupBy({ by: ["userId"], where: { createdAt: { gte: from }, NOT: { model: { startsWith: "tts:" } } }, _count: { _all: true } }),
    db.aiUsage.groupBy({ by: ["model"], where: { createdAt: { gte: from } }, _count: { _all: true }, _sum: { costMicros: true } }),
    getSetting("ai.voiceProvider"), getSetting("ai.elevenVoice"), getSetting("ai.elevenModel"), getSetting("ai.voiceSpeed"),
    elevenReady() ? elevenVoices() : Promise.resolve(null),
  ]);
  const eleven = elevenReady();
  const ids = byUser.map((u) => u.userId).filter((x): x is string => !!x);
  const names = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const keySet = !!process.env.ANTHROPIC_API_KEY;
  const askedBy = new Map(asked.map((a) => [a.userId, a._count._all]));
  const questions = asked.reduce((a, u) => a + u._count._all, 0);
  const voiceReady = naturalVoiceReady();
  const pct = budget ? Math.min(100, Math.round((spent / budget) * 100)) : 100;
  const quick = byModel.filter((x) => x.model.startsWith(QUICK_MODEL)).reduce((a, x) => ({ n: a.n + x._count._all, c: a.c + (x._sum.costMicros ?? 0) / 1e6 }), { n: 0, c: 0 });
  const tts = byModel.filter((x) => x.model.startsWith("tts:")).reduce((a, x) => ({ n: a.n + x._count._all, c: a.c + (x._sum.costMicros ?? 0) / 1e6 }), { n: 0, c: 0 });
  const deep = { n: questions - quick.n, c: Math.max(spent - quick.c - tts.c, 0) };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">AI assistant</h1>
      <p className="text-sm text-slate-600">AXIS answers the team&apos;s questions about the CRM (✨ Ask AXIS at the top of every screen). It only sees what each person&apos;s role can see, and it can&apos;t change anything. Quick lookups use Claude Haiku; harder questions use Claude Sonnet automatically.</p>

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

      {!voiceReady && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">Turn on the natural voice (Google Cloud)</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Go to <a className="text-violet-700 underline" href="https://console.cloud.google.com" target="_blank" rel="noreferrer">console.cloud.google.com</a> and sign in. If it asks, create a project named &quot;RyzeOS&quot; and add billing (a card).</li>
            <li>In the search bar at the top, type <b>Text-to-Speech API</b>, open it and click <b>Enable</b>.</li>
            <li>Search for <b>Credentials</b>, then <b>Create credentials</b>, then <b>API key</b>. Copy the key.</li>
            <li>Click the new key to edit it. Under <b>API restrictions</b>, choose <b>Restrict key</b>, tick <b>Cloud Text-to-Speech API</b>, and click <b>Save</b>.</li>
            <li>In Netlify: <b>Site configuration</b>, then <b>Environment variables</b>, then <b>Add a variable</b>. Key: <code className="rounded bg-slate-100 px-1">GOOGLE_TTS_API_KEY</code>, value: the key. Click <b>Create variable</b>.</li>
            <li>Go to <b>Deploys</b>, then <b>Trigger deploy</b>, then <b>Deploy site</b>.</li>
          </ol>
        </div>
      )}

      {!eleven && (
        <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
          <summary className="cursor-pointer font-semibold text-slate-900">Want more natural voices? Add ElevenLabs</summary>
          <p className="mt-2">ElevenLabs has very lifelike voices (hundreds to pick from) and a speed setting. About $0.04 per 1,000 characters on its fast model, roughly 5¢ per minute of talking, counted in the monthly limit below.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Go to <a className="text-violet-700 underline" href="https://elevenlabs.io" target="_blank" rel="noreferrer">elevenlabs.io</a> and sign up. A paid plan (Starter $6/month or Creator $22/month) includes more characters each month.</li>
            <li>Optional: open <b>Voices</b>, browse the <b>Voice Library</b>, and click <b>Add to my voices</b> on any you like. Those show up here.</li>
            <li>Click your profile (bottom left), then <b>API Keys</b>, then <b>Create API key</b>. Name it &quot;RyzeOS&quot; and copy it.</li>
            <li>In Netlify: <b>Site configuration</b>, then <b>Environment variables</b>, then <b>Add a variable</b>. Key: <code className="rounded bg-slate-100 px-1">ELEVENLABS_API_KEY</code>, value: the key. Click <b>Create variable</b>.</li>
            <li>Go to <b>Deploys</b>, then <b>Trigger deploy</b>, then <b>Deploy site</b>. Then come back here, pick <b>ElevenLabs</b> and a voice, and Save.</li>
          </ol>
        </details>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Spent this month</p><p className="text-2xl font-bold">{usd(spent)}</p><p className="text-xs text-slate-500">of {usd(budget)} limit</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Questions this month</p><p className="text-2xl font-bold">{questions.toLocaleString()}</p><p className="text-xs text-slate-500">{!questions ? "none yet" : spent / questions < 0.01 ? "less than 1¢ each" : `about ${usd(spent / questions)} each`}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Quick / deep answers</p><p className="text-2xl font-bold">{quick.n} / {deep.n}</p><p className="text-xs text-slate-500">{usd(quick.c)} Haiku · {usd(deep.c)} Sonnet{tts.n ? ` · ${usd(tts.c)} voice (${tts.n} voice clips)` : ""}</p></div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-violet-600"}`} style={{ width: `${pct}%` }} /></div>

      <form action={save} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" name="enabled" defaultChecked={!!enabled} className="h-5 w-5" /> Assistant on for the team</label>
        <label className="block text-sm font-medium">Monthly spending limit (dollars)
          <input name="budget" type="number" min={0} max={5000} step={1} defaultValue={budget} className="mt-1 block w-32 rounded-md border border-slate-300 px-2 py-1.5" />
          <span className="mt-1 block text-xs font-normal text-slate-500">When this month&apos;s spend reaches the limit, the assistant pauses until the 1st (Arizona time). Each person can ask up to 60 questions an hour.</span></label>
        <p className="text-xs text-slate-500">To turn it off for one role, use Settings, then Roles &amp; permissions (&quot;AI assistant&quot;).</p>
        <fieldset className="space-y-1.5 text-sm">
          <legend className="font-medium">Who reads answers aloud (and talks in voice mode)</legend>
          <label className="flex items-center gap-2"><input type="radio" name="provider" value="google" defaultChecked={provider !== "elevenlabs"} className="h-4 w-4" /> Google</label>
          <label className="flex flex-wrap items-center gap-x-2"><input type="radio" name="provider" value="elevenlabs" defaultChecked={provider === "elevenlabs"} disabled={!eleven} className="h-4 w-4" /> ElevenLabs (more natural){!eleven && <span className="w-full pl-6 text-xs text-slate-500">Add the ElevenLabs key first (steps above).</span>}</label>
        </fieldset>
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
          <span className="mt-1 block text-xs font-normal text-slate-500">Works for both Google and ElevenLabs voices.</span></label>
        <label className="block text-sm font-medium">Google voice
          <select name="voice" defaultValue={String(voiceSetting)} className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5">
            {VOICES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select></label>
        <label className="block text-sm font-medium">Google style instructions
          <textarea name="voiceStyle" rows={3} maxLength={500} defaultValue={String(voiceStyle)} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
          <span className="mt-1 block text-xs font-normal text-slate-500">How the voice should sound. Leave empty to use Google&apos;s Chirp 3 HD voice without a style. {voiceReady ? "Natural voice is on. It also plays when an iPhone is on Silent. About 1¢ per answer read aloud, counted in the monthly limit." : "Natural voice isn't set up yet, so phones use their built-in voice. The steps are above."}</span></label>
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
      <p className="text-xs text-slate-400">Models: {QUICK_MODEL} and {DEEP_MODEL}; voice: Google Chirp 3 HD, or {GEMINI_TTS_MODEL} with style instructions{eleven ? ", or ElevenLabs" : ""}. Costs here are estimates from Anthropic&apos;s list prices; your Anthropic bill is the final word. The questions themselves aren&apos;t saved.</p>
    </div>
  );
}
