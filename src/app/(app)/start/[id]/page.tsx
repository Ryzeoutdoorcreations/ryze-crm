import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAccess } from "@/lib/auth";
import { canStartNow, lateWords, startVia } from "@/lib/appointment-start";
import { StartAppointment } from "@/components/start-appointment";

const TZ = "America/Phoenix";
const time = (d: Date) => d.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

/**
 * The quick Start screen (David 2026-12-20). The "At X's? Tap to start" phone alert, the home screen and the Calendar all
 * open this: one big "Yes, start now" that saves the time and where the phone is, then goes to the customer.
 */
export default async function StartPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { user } = await requireAccess("scheduling");
  const { id } = await params;
  const via = startVia((await searchParams).from);
  const a = await db.appointment.findUnique({ where: { id }, select: { id: true, status: true, startAt: true, startedAt: true, assignedToId: true, customerId: true,
    customer: { select: { displayName: true, billingStreet1: true, billingCity: true } }, opportunity: { select: { property: { select: { street1: true, city: true } } } } } });
  if (!a) notFound();
  const customerHref = `/customers/${a.customerId}?appt=${a.id}`;
  if (a.assignedToId !== user.id) redirect(customerHref);
  const p = a.opportunity?.property;
  const address = (p?.street1 ? [p.street1, p.city] : [a.customer.billingStreet1, a.customer.billingCity]).filter(Boolean).join(", ");

  return (
    <div className="mx-auto max-w-md space-y-4 pt-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
        <p className="text-sm font-medium text-green-700">▶ Start appointment</p>
        <h1 className="text-2xl font-bold text-slate-900">{a.customer.displayName}</h1>
        {address && <p className="text-slate-600">{address}</p>}
        <p className="text-slate-600">Booked for {time(a.startAt)}</p>
      </div>
      {a.startedAt ? (
        <p className="rounded-xl border border-green-200 bg-green-50 p-4 text-base text-green-900">Already started at {time(a.startedAt)} · {lateWords(a.startAt, a.startedAt)}</p>
      ) : canStartNow(a) ? (
        <StartAppointment appointmentId={a.id} customer={a.customer.displayName} booked={time(a.startAt)} via={via} open then={customerHref} />
      ) : (
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-base text-slate-700">
          {["scheduled", "confirmed"].includes(a.status) ? "You can only start an appointment on its day." : "This appointment isn't booked anymore."}</p>
      )}
      <Link href={customerHref} className="block text-center text-violet-700 hover:underline">Go to the customer ›</Link>
    </div>
  );
}
