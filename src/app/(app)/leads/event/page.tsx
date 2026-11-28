import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { listReps } from "@/lib/reps";
import { BookNowFields } from "@/components/book-now-fields";
import { addEventLead } from "../actions";

const big = "w-full rounded-lg border border-slate-300 px-4 py-3 text-lg";

/** Tablet form for the events team: big fields, saves, and clears for the next person. */
export default async function EventLeadPage({ searchParams }: { searchParams: Promise<{ event?: string; saved?: string; error?: string; booked?: string }> }) {
  const { perms } = await requireAccess("leads", "create");
  const { event = "", saved, error, booked } = await searchParams;
  const reps = can(perms, "scheduling", "create") ? await listReps() : [];
  return (
    <div className="max-w-xl mx-auto space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Event sign-up</h1>
      {saved && <p className="rounded-lg bg-green-50 border border-green-200 px-4 py-3 text-green-900">Thanks! {saved} is saved{booked ? `, with an appointment ${booked}` : ""}. Ready for the next person.</p>}
      {error && <p className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-red-800">{error}</p>}
      <form action={addEventLead} className="space-y-3">
        <label className="block text-sm font-medium text-slate-700">Event<input name="campaign" defaultValue={event} required placeholder="e.g. Tucson Home Show 2026" className={big} /></label>
        <div className="grid grid-cols-2 gap-3">
          <input name="firstName" placeholder="First name" required autoComplete="off" className={big} />
          <input name="lastName" placeholder="Last name" autoComplete="off" className={big} />
        </div>
        <input name="phone" placeholder="Phone" inputMode="tel" required autoComplete="off" className={big} />
        <input name="email" placeholder="Email" type="email" autoComplete="off" className={big} />
        <input name="street" placeholder="Street address" autoComplete="off" className={big} />
        <div className="grid grid-cols-[1fr_8rem] gap-3"><input name="city" placeholder="City" autoComplete="off" className={big} /><input name="zip" placeholder="Zip" inputMode="numeric" autoComplete="off" className={big} /></div>
        <textarea name="notes" placeholder="What are they interested in? (turf, pavers, pergola…)" rows={2} className={big} />
        <BookNowFields reps={reps} large />
        <button className="w-full rounded-lg bg-violet-700 py-4 text-lg font-semibold text-white">Save and next</button>
      </form>
    </div>
  );
}
