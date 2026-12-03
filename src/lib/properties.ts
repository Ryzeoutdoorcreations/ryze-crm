import type { Prisma } from "@prisma/client";

/**
 * A customer's addresses (Property rows), main one first. "Main address" is the row with isBilling = true: it's the
 * address new quotes, deals and site drawings start on, and the one on the customer's header. Anything older comes next.
 */
export const PROPERTY_ORDER: Prisma.PropertyOrderByWithRelationInput[] = [{ isBilling: "desc" }, { createdAt: "asc" }];

type Addr = { street1?: string | null; street2?: string | null; city?: string | null; state?: string | null; zip?: string | null; name?: string | null };

/** "123 Main St, Apt 2, Chandler, AZ 85225" */
export const fullAddress = (p?: Addr | null) => (p ? [p.street1, p.street2, p.city, [p.state, p.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ") : "");

/** For pickers: "Rental · 123 Main St, Chandler" (label first when there is one). */
export const addressOption = (p: Addr) => {
  const short = [p.street1, p.city].filter(Boolean).join(", ") || "Address with no street";
  return p.name ? `${p.name} · ${short}` : short;
};
