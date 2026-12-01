"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveBookingConfig } from "@/lib/booking";
import { requireMessagesAdmin } from "../customer-messages/actions";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const lines = (s: string) => s.split(/[\n,]+/).map((x) => x.trim()).filter(Boolean);

export async function saveBookingAction(f: FormData) {
  const s = await requireMessagesAdmin();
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
