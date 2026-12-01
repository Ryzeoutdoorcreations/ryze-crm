"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveBookingConfig } from "@/lib/booking";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";

/** Owners/Admins (Settings), Office Staff (automations) and the Marketing Manager (marketing edit). */
export async function requireBookingAdmin() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!can(s.perms, "settings") && !can(s.perms, "automations", "edit") && !can(s.perms, "marketing", "edit")) redirect("/");
  return s;
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const lines = (s: string) => s.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);

export async function saveBookingAction(f: FormData) {
  const s = await requireBookingAdmin();
  const closed = lines(str(f, "closedDates"));
  const badDate = closed.find((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d));
  if (badDate) redirect(`/settings/booking?error=${encodeURIComponent(`Couldn't read the date "${badDate}". Pick dates with the date box.`)}`);
  await saveBookingConfig({
    enabled: f.get("enabled") === "1",
    minNoticeHours: Number(str(f, "minNoticeHours")),
    daysAhead: Number(str(f, "daysAhead")),
    minutes: Number(str(f, "minutes")),
    closedDates: closed,
    services: str(f, "services").split("\n").map((x) => x.trim()).filter(Boolean),
  }, s.user.id);
  revalidatePath("/settings/booking"); revalidatePath("/book");
  redirect(`/settings/booking?ok=${encodeURIComponent("Online booking saved.")}`);
}
