"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { bookAppointment, createLead, logContact, markLeadLost, setAppointmentStatus, CONTACT_OUTCOMES, APPOINTMENT_STATUS, type ContactOutcome } from "@/lib/leads";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const refresh = () => { revalidatePath("/leads"); revalidatePath("/pipeline"); revalidatePath("/calendar"); };

function leadFrom(f: FormData) {
  return { firstName: str(f, "firstName"), lastName: str(f, "lastName"), phone: str(f, "phone"), email: str(f, "email"), street: str(f, "street"),
    city: str(f, "city"), zip: str(f, "zip"), source: str(f, "source"), campaign: str(f, "campaign"), notes: str(f, "notes") };
}

export async function addLead(formData: FormData) {
  const { user } = await requireAccess("leads", "create");
  let res;
  try { res = await createLead(leadFrom(formData), user.id); }
  catch (e) { redirect(`/leads?error=${encodeURIComponent((e as Error).message)}`); }
  refresh();
  redirect(`/leads?added=${res.duplicate ? "existing" : "new"}&name=${encodeURIComponent(res.customer.displayName)}`);
}

/** Event tablet: same lead, then straight back to an empty form for the next person. */
export async function addEventLead(formData: FormData) {
  const { user } = await requireAccess("leads", "create");
  const event = str(formData, "campaign");
  let res;
  try { res = await createLead({ ...leadFrom(formData), source: "Events" }, user.id); }
  catch (e) { redirect(`/leads/event?event=${encodeURIComponent(event)}&error=${encodeURIComponent((e as Error).message)}`); }
  refresh();
  redirect(`/leads/event?event=${encodeURIComponent(event)}&saved=${encodeURIComponent(res.customer.displayName)}`);
}

export async function logContactAction(formData: FormData) {
  const { user } = await requireAccess("leads", "edit");
  const outcome = str(formData, "outcome") as ContactOutcome;
  if (!(outcome in CONTACT_OUTCOMES)) throw new Error("Unknown outcome");
  await logContact(str(formData, "opportunityId"), outcome, str(formData, "note") || null, user.id);
  refresh();
}

export async function lostAction(formData: FormData) {
  const { user } = await requireAccess("leads", "edit");
  await markLeadLost(str(formData, "opportunityId"), str(formData, "reason"), user.id);
  refresh();
}

export async function bookAction(formData: FormData) {
  const { user } = await requireAccess("scheduling", "create");
  const date = str(formData, "date"), time = str(formData, "time");
  const back = str(formData, "back") || "/leads";
  try {
    if (!date || !time) throw new Error("Pick a date and time.");
    // Arizona has no daylight saving time, so its offset is always -07:00.
    await bookAppointment({ opportunityId: str(formData, "opportunityId"), repId: str(formData, "repId"), startAt: new Date(`${date}T${time}:00-07:00`),
      minutes: Number(str(formData, "minutes")) || 90, notes: str(formData, "notes") || null }, user.id);
  } catch (e) {
    redirect(`${back}${back.includes("?") ? "&" : "?"}error=${encodeURIComponent((e as Error).message)}`);
  }
  refresh();
  redirect(`/calendar?day=${date}`);
}

export async function appointmentStatusAction(formData: FormData) {
  const { user } = await requireAccess("scheduling", "edit");
  const status = str(formData, "status") as keyof typeof APPOINTMENT_STATUS;
  if (!(status in APPOINTMENT_STATUS)) throw new Error("Unknown status");
  await setAppointmentStatus(str(formData, "appointmentId"), status, user.id);
  refresh();
}
