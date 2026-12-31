/**
 * Giving database connections back before Netlify freezes a server copy (EMAXCONN outage, 2026-12-31).
 *
 * Netlify pauses each copy of the server as soon as its request is done, and everything in it stops, timers included.
 * The pool's "close connections nobody has used for a while" timer therefore never went off: every paused copy kept its
 * connections for as long as Netlify kept the copy, and about 40 paused copies used up all 200 that Supabase's pooler
 * allows. Then every new query failed with "(EMAXCONN) max client connections reached".
 *
 * So connections are closed a moment after the last query, and Netlify is asked (waitUntil) not to pause the copy until
 * they are closed. Only copies that are working on a request hold connections.
 */
import type { Pool, PoolClient } from "pg";

/** How long a connection may sit unused. Long enough to be reused between one page's queries, short enough not to keep the copy busy. */
export const IDLE_MS = 100;

/** Next.js's hook for "keep this server copy running until this is done". Netlify's Next.js runtime fills it in; it's empty elsewhere. */
function waitUntil(work: Promise<unknown>) {
  const ctx = (globalThis as unknown as Record<symbol, { get?: () => { waitUntil?: (p: Promise<unknown>) => void } | undefined } | undefined>)[Symbol.for("@next/request-context")];
  ctx?.get?.()?.waitUntil?.(work);
}

/**
 * Wrap every query in the returned function: once none has run for IDLE_MS, `release` is called to close the connections.
 * The server copy is kept running until that has finished.
 *
 * `oneAtATime`: a query that arrives while `release` is running starts only after it, so a disconnect can never cut it
 * off. Not for the pg pool: its release waits for open transactions, whose next step would then be waiting for it.
 */
export function releaseWhenIdle(release: () => Promise<unknown>, { idleMs = IDLE_MS, oneAtATime = false } = {}) {
  let running = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let released: Promise<void> | undefined;
  let done: () => void = () => {};
  let releasing: Promise<void> | undefined;

  const finish = async () => {
    timer = undefined;
    const resolve = done;
    released = undefined; // a query from here on starts a new round
    const work = releasing = release().then(() => {}, (e) => console.error("[db] closing connections:", (e as Error).message));
    await work;
    if (releasing === work) releasing = undefined;
    resolve();
  };

  return async <T>(query: () => PromiseLike<T>): Promise<T> => {
    running++;
    clearTimeout(timer);
    released ??= new Promise<void>((r) => { done = r; });
    waitUntil(released);
    try {
      if (oneAtATime) while (releasing) await releasing;
      return await query();
    } finally {
      if (--running === 0) timer = setTimeout(finish, idleMs);
    }
  };
}

/**
 * Returns a function that waits until every connection of this pool is closed. The pool's own idle timer
 * (idleTimeoutMillis) does the closing; one still used by a long save is waited for, never cut off.
 */
export function poolCloser(pool: Pick<Pool, "totalCount" | "on">) {
  const open = new Set<unknown>();
  pool.on("connect", (c) => open.add(c));
  pool.on("remove", (c) => open.delete(c));
  const pause = () => new Promise((r) => setTimeout(r, 10));
  return async () => {
    while (pool.totalCount > 0) await pause();
    // The goodbye has been sent; give the pooler up to a second to hang up.
    for (let i = 0; open.size && i < 100; i++) await pause();
  };
}

export const isConnectionLimit = (e: unknown) => /EMAXCONN|max client connections|too many clients/i.test((e as Error | undefined)?.message ?? "");

/**
 * When the pooler is full, wait a moment and ask again (up to about 2 seconds) instead of failing the page right away.
 * Safe for saves too: the connection was refused, so nothing has been sent to the database yet.
 */
export function retryWhenFull(pool: Pool, waits = [100, 300, 600, 1000]) {
  const connect = pool.connect.bind(pool) as () => Promise<PoolClient>;
  const attempt = async () => {
    for (let i = 0; ; i++) {
      try {
        return await connect();
      } catch (e) {
        if (i >= waits.length || !isConnectionLimit(e)) throw e;
        await new Promise((r) => setTimeout(r, waits[i] * (0.75 + Math.random() / 2)));
      }
    }
  };
  type Callback = (err: Error | undefined, client: PoolClient | undefined, release: (e?: Error | boolean) => void) => void;
  pool.connect = ((cb?: Callback) => {
    const client = attempt();
    if (!cb) return client;
    client.then((c) => cb(undefined, c, c.release), (e: Error) => cb(e, undefined, () => {}));
  }) as Pool["connect"];
  return pool;
}
