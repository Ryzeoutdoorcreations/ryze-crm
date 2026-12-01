import { getSession } from "@/lib/auth";
import { chatAccess } from "@/lib/chat";
import { getSetting } from "@/lib/settings";
import { PushToggle } from "@/components/chat/push-toggle";
import { setFieldCrewAction } from "./actions";

/** On a phone the list fills the screen (from the layout); on iPad and computer this sits beside it. */
export default async function MessagesHome() {
  const s = (await getSession())!;
  const a = await chatAccess(s);
  const crew = a.manager ? await getSetting("messages.fieldCrew") : null;
  return (
    <div className="mx-auto max-w-md space-y-5 p-6 text-center">
      <div className="text-5xl">💬</div>
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Team messages</h2>
        <p className="mt-1 text-sm text-slate-500">Pick a conversation, or tap <b>+</b> to message someone or start a channel. Type <b>@</b> and a name to get someone&apos;s attention, and tap ☆ to star a conversation.</p>
      </div>
      <PushToggle />
      {crew && (
        <form action={setFieldCrewAction} className="rounded-2xl border border-slate-200 bg-white p-4 text-left text-sm">
          <div className="font-medium text-slate-900">What can Field Crew see?</div>
          <p className="mt-0.5 text-xs text-slate-500">Mostly subcontractors. Only managers see this.</p>
          <div className="mt-2 space-y-1.5">
            {[["added", "Only messages to them and channels they're added to"], ["all", "Everything, same as staff"], ["none", "No messages at all"]].map(([v, l]) => (
              <label key={v} className="flex items-center gap-2"><input type="radio" name="mode" value={v} defaultChecked={crew === v} /> {l}</label>
            ))}
          </div>
          <button className="mt-3 rounded-full bg-slate-900 px-4 py-1.5 text-white">Save</button>
        </form>
      )}
    </div>
  );
}
