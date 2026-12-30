import type { Instrumentation } from "next";

/** Next calls this for every error on the server; it's saved with its error code (src/lib/server-errors.ts). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  // Inside the if, so the database code stays out of the middleware's bundle.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { recordServerError } = await import("./lib/server-errors");
    await recordServerError(error, request, context);
  }
};
