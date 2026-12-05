/**
 * Which card processor the Pay online buttons use: the Patriot Payments gateway once it's set up (David 2026-12-04), else Stripe.
 * Either one switched off in Settings > Integrations is skipped, so turning the gateway off falls back to Stripe (if its keys are set).
 */
import { patriotReady } from "./patriot";
import { stripeReady } from "./stripe";

export const onlineProvider = async (): Promise<"patriot" | "stripe" | null> => ((await patriotReady()) ? "patriot" : (await stripeReady()) ? "stripe" : null);
export const onlinePayReady = async () => (await onlineProvider()) !== null;
