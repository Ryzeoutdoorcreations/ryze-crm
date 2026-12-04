/** Which card processor the Pay online buttons use: Hyfin once it's set up (David 2026-12-04), else Stripe. */
import { hyfinReady } from "./hyfin";
import { stripeReady } from "./stripe";

export const onlinePayReady = () => hyfinReady() || stripeReady();
export const onlineProvider = (): "hyfin" | "stripe" | null => (hyfinReady() ? "hyfin" : stripeReady() ? "stripe" : null);
