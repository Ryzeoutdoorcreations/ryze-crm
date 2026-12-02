import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { placesReady } from "@/lib/places";
import { eventConfig, eventToRepeat, todayAz } from "@/lib/events";
import { EventForm } from "@/components/events/event-form";

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ error?: string; from?: string }> }) {
  const { perms } = await requireAccess("events", "create");
  const { error, from } = await searchParams;
  const [cfg, copy] = await Promise.all([eventConfig(), from ? eventToRepeat(from) : null]);
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/events" className="text-sm text-violet-700 hover:underline">‹ Events</Link>
      <h1 className="text-2xl font-bold text-slate-900">{copy ? "Book again" : "New event"}</h1>
      {copy && <p className="text-sm text-slate-600">Everything from {copy.name} is filled in. Pick the new days and check the details.</p>}
      {error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}
      <EventForm copy={copy && !can(perms, "events_directory") ? { ...copy, contacts: [] } : copy} lookup={placesReady()} radiusFeet={cfg.radiusFeet} today={todayAz()} />
    </div>
  );
}
