"use server";
import { requireAccess } from "@/lib/auth";
import { dayMap, type DayMap } from "@/lib/day-map";
import { appointmentScope, ownOpportunity } from "@/lib/scope";

/** Data for the live map inside booking forms. */
export async function loadDayMap(p: { day: string; leadId?: string | null; street?: string; city?: string; zip?: string; name?: string }): Promise<DayMap | { error: string }> {
  const session = await requireAccess("scheduling");
  if (p.leadId) await ownOpportunity(session, p.leadId);
  try {
    return await dayMap({ scope: appointmentScope(session), day: p.day, leadId: p.leadId, addr: p.leadId ? null : { street: p.street, city: p.city, zip: p.zip }, leadName: p.name });
  } catch (e) {
    console.error("loadDayMap", e);
    return { error: "Couldn't load the map." };
  }
}
