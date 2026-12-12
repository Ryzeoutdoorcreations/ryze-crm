/**
 * Server action errors in plain words (David 2026-12-12). In production Next.js hides what went wrong on the server and
 * shows "An error occurred in the Server Components render… digest…", which means nothing to a rep. Real messages we
 * wrote ourselves pass through; that one (and other framework noise) becomes `fallback`.
 */
export function isServerCrash(e: unknown) {
  return /Server Components render|digest property|unexpected response was received from the server/i.test(String((e as Error)?.message ?? e ?? ""));
}

export function actionErrorText(e: unknown, fallback: string) {
  const msg = String((e as Error)?.message ?? "").trim();
  return !msg || isServerCrash(e) ? fallback : msg;
}
