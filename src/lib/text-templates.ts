import "server-only";
import { db } from "./db";

/** Ready-made texts for a customer: next appointment confirmation, running late, and a review ask. */
export async function textTemplates(customerId: string, displayName: string): Promise<[string, string][]> {
  const nextAppt = await db.appointment.findFirst({ where: { customerId, status: { in: ["scheduled", "confirmed"] }, startAt: { gte: new Date() } }, orderBy: { startAt: "asc" }, include: { assignedTo: { select: { name: true } } } });
  const first = displayName.split(/[ /&]/)[0];
  return [
    ...(nextAppt ? [["Confirm appointment", `Hi ${first}, this is Ryze Outdoor Creations confirming your design appointment on ${nextAppt.startAt.toLocaleString("en-US", { timeZone: "America/Phoenix", weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${nextAppt.assignedTo ? ` with ${nextAppt.assignedTo.name.split(" ")[0]}` : ""}. Reply YES to confirm or let us know if you need a different time.`] as [string, string]] : []),
    ["Running late", `Hi ${first}, this is Ryze Outdoor Creations. We're running about 15 minutes behind, sorry for the wait! We'll be there shortly.`],
    ["Thank you / review", `Hi ${first}, thank you for choosing Ryze Outdoor Creations! If you're happy with your project, a quick Google review would mean a lot to our team.`],
  ];
}
