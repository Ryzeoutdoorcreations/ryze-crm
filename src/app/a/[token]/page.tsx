import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { confirmationByToken, pickableSlots, stillOpen, whenWords } from "@/lib/appointment-confirm";
import { getSetting } from "@/lib/settings";
import { DEFAULT_TITLE, repPhotoUrl } from "@/lib/rep-profile";
import { ConfirmPanel } from "./confirm-panel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your Ryze appointment", robots: { index: false } };

const TZ = "America/Phoenix";
const KIND: Record<string, string> = { sales: "design appointment", measure: "measure visit", service: "service visit", install: "install" };

/** Public page from the day-before "please confirm" text and email (ryzeos.net/a/<token>). Always light. */
export default async function ConfirmPage({ params }: { params: Promise<{ token: string }> }) {
  const c = await confirmationByToken((await params).token);
  if (!c) notFound();
  const a = c.appointment, cust = a.customer;
  const phone = await getSetting("company.phone");
  const tel = phone.replace(/[^\d+]/g, "");
  const first = cust.firstName?.trim() || cust.displayName.split(/[\s/&]+/)[0];
  const prop = cust.properties[0];
  const address = prop?.street1 ? [prop.street1, prop.city].filter(Boolean).join(", ") : cust.billingStreet1 ? [cust.billingStreet1, cust.billingCity].filter(Boolean).join(", ") : "";
  const open = stillOpen(a);
  const rep = a.assignedTo?.active ? a.assignedTo : null;
  // The answer only counts for the time it was about; after a move by the office, they can answer again.
  const sameTime = c.startAt.getTime() === a.startAt.getTime() || (c.newStartAt?.getTime() === a.startAt.getTime());
  const days = open && a.type === "sales" ? await pickableSlots(a.startAt, undefined, prop?.city || cust.billingCity) : [];
  const dateLine = a.startAt.toLocaleDateString("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" });
  const timeLine = a.startAt.toLocaleTimeString("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" });

  return (
    <main className="min-h-dvh bg-slate-100 px-4 py-6 sm:py-12">
      <div className="mx-auto max-w-md overflow-hidden rounded-2xl bg-white shadow-sm">
        <div className="flex items-center gap-3 bg-[#0b0b10] px-5 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/ryze-logo.png" alt="" className="h-10 w-10 rounded-lg" />
          <p className="font-semibold text-white">Ryze Outdoor Creations</p>
        </div>
        <div className="px-5 pb-7 pt-6">
          <p className="text-slate-600">Hi {first},</p>
          <p className="mt-1 text-sm font-medium uppercase tracking-wide text-violet-700">Your {KIND[a.type] ?? "appointment"}</p>
          <p className="mt-1 text-2xl font-bold leading-tight text-slate-900">{dateLine}</p>
          <p className="text-2xl font-bold leading-tight text-slate-900">{timeLine}</p>
          {address && <p className="mt-2 text-slate-600">{address}</p>}
          {rep && (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
              {rep.photoAt
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={repPhotoUrl(rep, false) ?? ""} alt="" className="h-12 w-12 rounded-full object-cover" />
                : <div className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-700 font-bold text-white">{rep.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</div>}
              <div className="min-w-0"><p className="font-semibold text-slate-900">{rep.name}</p><p className="text-sm text-slate-500">{rep.jobTitle || DEFAULT_TITLE}</p></div>
            </div>
          )}
          <ConfirmPanel token={c.token} open={open} status={a.unconfirmedIssued ? "scheduled" : a.status} answer={sameTime ? c.response : null} newWhen={c.newStartAt ? whenWords(c.newStartAt) : null}
            when={whenWords(a.startAt)} days={days} canPick={a.type === "sales"} phone={phone} tel={tel} />
        </div>
      </div>
      <p className="mx-auto mt-4 max-w-md text-center text-xs text-slate-500">Questions? Call us at <a href={`tel:${tel}`} className="underline">{phone}</a>.</p>
    </main>
  );
}
