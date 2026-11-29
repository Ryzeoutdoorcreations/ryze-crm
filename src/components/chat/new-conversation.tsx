"use client";
import Link from "next/link";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { createChannelAction, startDmAction } from "@/app/(app)/messages/actions";
import { PeoplePicker } from "./people-picker";

function Submit({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="w-full rounded-full bg-violet-700 py-2.5 font-medium text-white disabled:opacity-60">{pending ? "One moment…" : children}</button>;
}

/** "+ New": message someone (or a small group), or start a channel. */
export function NewConversation({ people, canCreate, tab: first }: { people: { id: string; name: string; role: string }[]; canCreate: boolean; tab: "dm" | "channel" }) {
  const [tab, setTab] = useState(first);
  const [vis, setVis] = useState<"team" | "private">("team");
  const [state, create] = useActionState(createChannelAction, {});
  const tabBtn = (t: "dm" | "channel", label: string) => (
    <button type="button" onClick={() => setTab(t)} className={`flex-1 rounded-full py-1.5 text-sm ${tab === t ? "bg-white font-medium text-slate-900 shadow-sm" : "text-slate-500"}`}>{label}</button>
  );
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 py-2 md:px-4">
        <Link href="/messages" className="rounded-full px-2 py-1 text-2xl leading-none text-violet-700 md:hidden" aria-label="Back">‹</Link>
        <h2 className="font-semibold text-slate-900">New message</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-md space-y-4">
          {canCreate && <div className="flex rounded-full bg-slate-200 p-1">{tabBtn("dm", "Message people")}{tabBtn("channel", "New channel")}</div>}
          {tab === "dm" ? (
            <form action={startDmAction} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
              <p className="text-sm text-slate-500">Pick one person, or a few for a group message.</p>
              <PeoplePicker people={people} />
              <Submit>Start conversation</Submit>
            </form>
          ) : (
            <form action={create} className="space-y-3 rounded-2xl bg-white p-4 text-sm shadow-sm">
              <label className="block font-medium text-slate-700">Channel name
                <div className="mt-1 flex items-center rounded-lg border border-slate-300 px-3"><span className="text-slate-400">#</span>
                  <input name="name" required maxLength={40} placeholder="e.g. sales-team" className="w-full px-1 py-2 text-base outline-none" /></div></label>
              <label className="block font-medium text-slate-700">What it&apos;s for (optional)
                <input name="description" maxLength={200} placeholder="e.g. Daily wins and deal help" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base" /></label>
              <fieldset className="space-y-2">
                <legend className="font-medium text-slate-700">Who&apos;s in it</legend>
                <label className="flex items-start gap-2"><input type="radio" name="visibility" value="team" checked={vis === "team"} onChange={() => setVis("team")} className="mt-1" />
                  <span><b>Whole team</b><br /><span className="text-xs text-slate-500">Everyone on staff, including people added later. Field crew don&apos;t see it.</span></span></label>
                <label className="flex items-start gap-2"><input type="radio" name="visibility" value="private" checked={vis === "private"} onChange={() => setVis("private")} className="mt-1" />
                  <span><b>🔒 Private</b><br /><span className="text-xs text-slate-500">Only the people you pick. Use this for a crew or a small group.</span></span></label>
              </fieldset>
              {vis === "private" && <PeoplePicker people={people} />}
              {state.error && <p className="text-red-600">{state.error}</p>}
              <Submit>Create channel</Submit>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
