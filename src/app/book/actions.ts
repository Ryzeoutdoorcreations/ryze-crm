"use server";
import { headers } from "next/headers";
import { bookOnline, type BookingResult } from "@/lib/booking";

const str = (f: FormData, k: string, max = 300) => String(f.get(k) ?? "").slice(0, max);

/** The public booking form posts here. No login: spam checks and open-time checks are in bookOnline. */
export async function bookOnlineAction(_prev: BookingResult | null, f: FormData): Promise<BookingResult> {
  const h = await headers();
  const ip = (h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "").trim() || null;
  return bookOnline({
    firstName: str(f, "firstName"), lastName: str(f, "lastName"), phone: str(f, "phone"), email: str(f, "email"),
    street: str(f, "street"), city: str(f, "city"), zip: str(f, "zip"), services: f.getAll("service").map(String).slice(0, 30),
    notes: str(f, "notes", 1000), startIso: str(f, "start"), src: str(f, "src", 30), ticket: str(f, "t", 100), trap: str(f, "website"), ip,
  });
}
