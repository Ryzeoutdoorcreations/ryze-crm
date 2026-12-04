/** Which card processor the Pay online buttons use: the Patriot Payments gateway once it's set up (David 2026-12-04), else Stripe. */
import { patriotReady } from "./patriot";
import { stripeReady } from "./stripe";

export const onlinePayReady = () => patriotReady() || stripeReady();
export const onlineProvider = (): "patriot" | "stripe" | null => (patriotReady() ? "patriot" : stripeReady() ? "stripe" : null);
