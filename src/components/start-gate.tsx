import { pendingStart } from "@/lib/appointment-start";
import { StartGateCard } from "./start-gate-card";

const WHAT = { drawing: "the site drawing", quote: "the quote", design: "the design" } as const;

/**
 * David 2026-12-20: "The rep cannot build a quote or design in the customer's file until they click Start appointment. If
 * they click on site drawing it automatically makes them start the appointment." Put on the site drawing, quote and
 * pergola / BBQ design pages. When the person opening it is the rep on today's not-started sales appointment with this
 * customer (within an hour of it), a full-screen card covers the page with one button that starts the appointment and opens
 * the tool. Everyone else, and the rep before that hour (prep), sees the page as normal.
 */
export async function StartGate({ customerId, userId, tool }: { customerId: string | null | undefined; userId: string; tool: keyof typeof WHAT }) {
  const a = await pendingStart(customerId, userId).catch(() => null);
  if (!a) return null;
  return <StartGateCard appointmentId={a.id} customer={a.customer} customerId={customerId!} tool={tool} what={WHAT[tool]}
    booked={a.startAt.toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })} />;
}
