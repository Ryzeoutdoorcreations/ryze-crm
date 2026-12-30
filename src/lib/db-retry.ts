/**
 * Short database drops ("RyzeOS didn't load", David 2026-12-30). A connection that drops, or a pooler that is full for a
 * moment, failed the whole screen even though the same lookup works a moment later. Lookups are tried again; saves never
 * are, because a save whose answer got lost may already have gone through.
 */
const DROPPED = /Connection terminated|timeout exceeded when trying to connect|ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|connection error and is not queryable|Client was closed|max client connections reached|EMAXCONN|ECHECKOUTTIMEOUT|EDBHANDLEREXITED|DbHandler exited|too many clients|remaining connection slots|Can't reach database server|Timed out fetching a new connection|terminating connection due to administrator command|database system is (starting up|shutting down|not accepting)/i;

export const isDroppedConnection = (e: unknown) => DROPPED.test(e instanceof Error ? e.message : String(e));

/** Waits before each new try. */
const WAITS_MS = [150, 600];
/** A lookup that already took this long isn't tried again: the page would run into Netlify's time limit. */
const GIVE_UP_AFTER_MS = 6_000;

export async function retryRead<T>(run: () => PromiseLike<T>, waits = WAITS_MS): Promise<T> {
  const started = Date.now();
  for (let i = 0; ; i++) {
    try {
      return await run();
    } catch (e) {
      if (i >= waits.length || !isDroppedConnection(e) || Date.now() - started > GIVE_UP_AFTER_MS) throw e;
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
}
