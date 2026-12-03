"use server";
import { customerCallMe, customerConfirm, customerReschedule, type ConfirmResult } from "@/lib/appointment-confirm";

/** The customer's Confirm / Reschedule page posts here. No login: the private link's token is the key. */
export async function confirmAction(token: string): Promise<ConfirmResult> {
  return customerConfirm(String(token).slice(0, 40));
}
export async function rescheduleAction(token: string, iso: string, note: string): Promise<ConfirmResult> {
  return customerReschedule(String(token).slice(0, 40), String(iso).slice(0, 40), String(note ?? "").slice(0, 500));
}
export async function callMeAction(token: string, note: string): Promise<ConfirmResult> {
  return customerCallMe(String(token).slice(0, 40), String(note ?? "").slice(0, 500));
}
