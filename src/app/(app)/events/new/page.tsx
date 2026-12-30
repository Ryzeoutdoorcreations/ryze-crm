import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { db } from "@/lib/db";
import { can, seesAllEvents } from "@/lib/permissions";
import { placesReady } from "@/lib/places";
import { eventConfig, eventKey, eventToRepeat, todayAz } from "@/lib/events";
import { EventForm } from "@/components/events/event-form";
import { SameEventPicker } from "@/components/events/same-event-picker";

/** Every event we've done or booked, once each (the newest one), for "Same event as before?". */
async function pastEvents() {
  const seen = new Map<string, { id: string; name: string; hint: string }>();
  for (const e of await db.event.findMany({ orderBy: { startDay: "desc" }, take: 1000, select: { id: true, name: true, venue: true, city: true } })) {
    const k = eventKey(e.name) || e.name;
    if (!seen.has(k)) seen.set(k, { id: e.id, name: e.name, hint: e.city || e.venue || "" });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ error?: string; from?: string }> }) {
  const { perms } = await requireAccess("events", "create");
  const { error, from } = await searchParams;
  const [cfg, copy, past] = await Promise.all([eventConfig(), from ? eventToRepeat(from) : null, seesAllEvents(perms) ? pastEvents() : []]);
  // Opened from an older date of the same event: show that event as the picked one.
  const pickedId = copy ? past.find((e) => (eventKey(e.name) || e.name) === (eventKey(copy.name) || copy.name))?.id ?? "" : "";
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/events" className="text-sm text-violet-700 hover:underline">‹ Events</Link>
      <h1 className="text-2xl font-bold text-slate-900">{copy ? "Schedule again" : "New event"}</h1>
      {copy && <p className="text-sm text-slate-600">Everything from {copy.name} is filled in. Pick the new days, or make it repeat, and check the details.</p>}
      {error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}
      {past.length > 0 && <SameEventPicker events={past} value={pickedId} />}
      <EventForm key={copy?.id ?? "new"} copy={copy && !can(perms, "events_directory") ? { ...copy, contacts: [] } : copy} lookup={placesReady()} radiusFeet={cfg.radiusFeet} today={todayAz()} />
    </div>
  );
}
