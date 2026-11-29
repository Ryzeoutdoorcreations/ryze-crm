"use client";
import { useState } from "react";
import { addMembersAction, archiveChannelAction, editChannelAction, removeMemberAction, setMutedAction } from "@/app/(app)/messages/actions";
import type { ConvChannel } from "./conversation";
import { PeoplePicker } from "./people-picker";
import { Avatar } from "./util";

export type Person = { id: string; name: string; role: string };

/** The ⓘ sheet: who's in it, mute, add people, and (for the channel's maker or a manager) rename, privacy and archive. */
export function ChannelDetails({ channel, me, people, canManage, onClose }: { channel: ConvChannel; me: { id: string }; people: Person[]; canManage: boolean; onClose: () => void }) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sure, setSure] = useState(false);
  const isChannel = channel.kind === "channel";
  const memberIds = new Set(channel.members.map((m) => m.id));
  const btn = "rounded-full border border-slate-300 px-4 py-1.5 text-sm text-slate-700";
  return (
    <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-label="Conversation details">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/40" />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[88vh] max-w-lg overflow-y-auto rounded-t-3xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:bottom-auto md:top-16 md:rounded-3xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300 md:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-slate-900">{isChannel ? `#${channel.name}` : channel.title}</h2>
            {channel.description && <p className="text-sm text-slate-500">{channel.description}</p>}
            {isChannel && <p className="mt-0.5 text-xs text-slate-500">{channel.team ? "Team channel: everyone on staff is in it." : "🔒 Private: only the people below can see it."}</p>}
          </div>
          <button type="button" onClick={onClose} className={btn}>Done</button>
        </div>

        <form action={setMutedAction} className="mt-4 flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
          <input type="hidden" name="channelId" value={channel.id} />
          <input type="hidden" name="muted" value={channel.muted ? "0" : "1"} />
          <div><div className="text-sm font-medium text-slate-900">{channel.muted ? "🔕 Muted" : "🔔 Notifications on"}</div>
            <div className="text-xs text-slate-500">{channel.muted ? "No alerts from this conversation, and it doesn't count toward your badge." : "You get an alert for each new message."}</div></div>
          <button className={btn}>{channel.muted ? "Unmute" : "Mute"}</button>
        </form>

        {editing && canManage && (
          <form action={async (f) => { await editChannelAction(f); setEditing(false); }} className="mt-4 space-y-2 rounded-2xl border border-slate-200 p-4 text-sm">
            <input type="hidden" name="channelId" value={channel.id} />
            <label className="block">Name<input name="name" defaultValue={channel.name} required className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="block">What it&apos;s for (optional)<input name="description" defaultValue={channel.description} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <div className="flex gap-4">
              <label className="flex items-center gap-1.5"><input type="radio" name="visibility" value="team" defaultChecked={channel.team} /> Whole team</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="visibility" value="private" defaultChecked={!channel.team} /> Private</label>
            </div>
            <div className="flex gap-2"><button className="rounded-full bg-slate-900 px-4 py-1.5 text-white">Save</button><button type="button" onClick={() => setEditing(false)} className={btn}>Cancel</button></div>
          </form>
        )}

        {!channel.team && (
          <div className="mt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-700">{channel.members.length} {channel.members.length === 1 ? "person" : "people"}</h3>
              {!adding && <button type="button" onClick={() => setAdding(true)} className="text-sm font-medium text-violet-700">+ Add people</button>}
            </div>
            {adding && (
              <form action={async (f) => { await addMembersAction(f); setAdding(false); }} className="mt-2 rounded-2xl border border-slate-200 p-3">
                <input type="hidden" name="channelId" value={channel.id} />
                {channel.kind === "dm" && <p className="mb-2 text-xs text-slate-500">This starts a new group conversation, so what was said here stays between you.</p>}
                <PeoplePicker people={people.filter((p) => !memberIds.has(p.id))} />
                <div className="mt-2 flex gap-2"><button className="rounded-full bg-violet-700 px-4 py-1.5 text-sm text-white">Add</button><button type="button" onClick={() => setAdding(false)} className={btn}>Cancel</button></div>
              </form>
            )}
            <ul className="mt-2 divide-y divide-slate-100">
              {channel.members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-2">
                  <Avatar id={m.id} name={m.name} size={32} />
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium text-slate-900">{m.name}{m.id === me.id && " (you)"}</div><div className="text-xs text-slate-500">{m.role}</div></div>
                  {isChannel && (m.id === me.id || canManage) && (
                    <form action={removeMemberAction}><input type="hidden" name="channelId" value={channel.id} /><input type="hidden" name="userId" value={m.id} />
                      <button className="text-xs text-slate-500 hover:text-red-600">{m.id === me.id ? "Leave" : "Remove"}</button></form>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {isChannel && canManage && (
          <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {!editing && <button type="button" onClick={() => setEditing(true)} className={btn}>Edit channel</button>}
            {!sure ? <button type="button" onClick={() => setSure(true)} className="rounded-full border border-red-200 px-4 py-1.5 text-sm text-red-600">Archive channel</button> : (
              <form action={archiveChannelAction} className="flex items-center gap-2 text-sm">
                <input type="hidden" name="channelId" value={channel.id} />
                <span className="text-slate-600">Hide it for everyone?</span>
                <button className="rounded-full bg-red-600 px-4 py-1.5 text-white">Archive</button>
                <button type="button" onClick={() => setSure(false)} className={btn}>No</button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
