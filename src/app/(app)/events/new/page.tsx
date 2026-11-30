import Link from "next/link";
import { requireAccess } from "@/lib/auth";
import { placesReady } from "@/lib/places";
import { eventConfig, todayAz } from "@/lib/events";
import { EventForm } from "@/components/events/event-form";

export default async function NewEventPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAccess("events", "create");
  const { error } = await searchParams;
  const cfg = await eventConfig();
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/events" className="text-sm text-violet-700 hover:underline">‹ Events</Link>
      <h1 className="text-2xl font-bold text-slate-900">New event</h1>
      {error && <p className="rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}
      <EventForm lookup={placesReady()} radiusFeet={cfg.radiusFeet} today={todayAz()} />
    </div>
  );
}
