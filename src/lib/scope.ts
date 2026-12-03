/**
 * "Only their own records" (the Sales Rep role): filters for every list, and checks for every detail page.
 * A rep's customers are the ones assigned to them, plus anyone with a deal they own or an appointment they run or shadow.
 */
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

type Session = { user: { id: string; role: { ownRecordsOnly: boolean } } };
export const ownOnly = (s: Session) => s.user.role.ownRecordsOnly;

export function customerScope(s: Session): Prisma.CustomerWhereInput {
  if (!ownOnly(s)) return {};
  const id = s.user.id;
  return { OR: [{ assignedToId: id }, { opportunities: { some: { ownerId: id } } }, { appointments: { some: { OR: [{ assignedToId: id }, { shadows: { some: { id } } }] } } }] };
}
export const opportunityScope = (s: Session): Prisma.OpportunityWhereInput =>
  ownOnly(s) ? { OR: [{ ownerId: s.user.id }, { customer: { assignedToId: s.user.id } }] } : {};
/** Appointments a user runs or rides along on (shadowing). */
export const myAppointments = (userId: string): Prisma.AppointmentWhereInput => ({ OR: [{ assignedToId: userId }, { shadows: { some: { id: userId } } }] });
export const appointmentScope = (s: Session): Prisma.AppointmentWhereInput => (ownOnly(s) ? myAppointments(s.user.id) : {});
/** Training (2026-12-03): practice appointments (test customers) only show on the calendar of the person they belong to. */
export const hidePractice = (userId: string): Prisma.AppointmentWhereInput => ({ OR: [{ customer: { isTest: false } }, { assignedToId: userId }] });
export const quoteScope = (s: Session): Prisma.QuoteWhereInput => (ownOnly(s) ? { customer: customerScope(s) } : {});
export const contractScope = (s: Session): Prisma.ContractWhereInput => (ownOnly(s) ? { customer: customerScope(s) } : {});

/** For detail pages and actions: a rep opening someone else's customer gets "not found". */
export async function assertCustomer(s: Session, customerId: string | null | undefined) {
  if (!ownOnly(s)) return;
  if (!customerId || !(await db.customer.count({ where: { id: customerId, ...customerScope(s) } }))) notFound();
}

/** Same checks for server actions, starting from whatever id the form sends. */
export const ownQuote = async (s: Session, quoteId: string) => ownOnly(s) && assertCustomer(s, (await db.quote.findUnique({ where: { id: quoteId }, select: { customerId: true } }))?.customerId);
export const ownOption = async (s: Session, optionId: string) => ownOnly(s) && assertCustomer(s, (await db.quoteOption.findUnique({ where: { id: optionId }, select: { quote: { select: { customerId: true } } } }))?.quote.customerId);
export const ownLine = async (s: Session, lineId: string) => ownOnly(s) && assertCustomer(s, (await db.quoteLineItem.findUnique({ where: { id: lineId }, select: { option: { select: { quote: { select: { customerId: true } } } } } }))?.option.quote.customerId);
export const ownContract = async (s: Session, contractId: string) => ownOnly(s) && assertCustomer(s, (await db.contract.findUnique({ where: { id: contractId }, select: { customerId: true } }))?.customerId);
export const ownOpportunity = async (s: Session, oppId: string) => ownOnly(s) && assertCustomer(s, (await db.opportunity.findUnique({ where: { id: oppId }, select: { customerId: true } }))?.customerId);
/** `running`: changes (move, status, notes) are for the rep running it, not a rep who is only shadowing. */
export const ownAppointment = async (s: Session, apptId: string, opts: { running?: boolean } = {}) => {
  if (!ownOnly(s)) return;
  if (!(await db.appointment.count({ where: { id: apptId, ...(opts.running ? { assignedToId: s.user.id } : myAppointments(s.user.id)) } }))) notFound();
};
export const invoiceScope = (s: Session): Prisma.InvoiceWhereInput => (ownOnly(s) ? { customer: customerScope(s) } : {});
export const jobScope = (s: Session): Prisma.JobWhereInput => (ownOnly(s) ? { customer: customerScope(s) } : {});
export const ownInvoice = async (s: Session, invoiceId: string) => ownOnly(s) && assertCustomer(s, (await db.invoice.findUnique({ where: { id: invoiceId }, select: { customerId: true } }))?.customerId);
export const ownJob = async (s: Session, jobId: string) => ownOnly(s) && assertCustomer(s, (await db.job.findUnique({ where: { id: jobId }, select: { customerId: true } }))?.customerId);
