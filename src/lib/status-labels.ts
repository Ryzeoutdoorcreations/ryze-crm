import type { Dot } from "@/components/simple-list";

/** How each status reads in the lists and on the customer page, with its dot colour. */
export const QUOTE_STATUS: Record<string, [string, Dot]> = {
  draft: ["Draft", "gray"], sent: ["Awaiting response", "amber"], viewed: ["Viewed", "amber"], changes_requested: ["Changes requested", "red"],
  approved: ["Approved", "green"], converted: ["Converted", "blue"], archived: ["Archived", "gray"], lost: ["Lost", "gray"],
};
export const CONTRACT_STATUS: Record<string, [string, Dot]> = {
  draft: ["Draft", "gray"], sent: ["Sent", "amber"], viewed: ["Opened", "amber"], signed: ["Signed", "green"], void: ["Voided", "gray"],
};
export const INVOICE_DOTS: Record<string, Dot> = { draft: "gray", sent: "blue", partial: "amber", past_due: "red", paid: "green", void: "gray" };
