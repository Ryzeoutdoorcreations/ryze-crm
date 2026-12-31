import type { Prisma } from "@prisma/client";

/** Activity logged when someone is put in with "Add customer" (src/lib/customer-add.ts) instead of coming in as a lead. */
export const ADDED_DIRECTLY = "customer_added";

/** Added as a customer and no deal started since: shown as "Customer", not "Lead" (list, Lead chip and customer page). */
export const NOT_A_LEAD: Prisma.CustomerWhereInput = { opportunities: { none: {} }, activities: { some: { type: ADDED_DIRECTLY } } };
