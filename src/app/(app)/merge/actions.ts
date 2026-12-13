"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { canMergeCustomers, canMergeWithWork, markNotDuplicate, mergeCustomers } from "@/lib/customer-merge";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Only go back to a page inside the app. */
const safeBack = (b: string) => (b.startsWith("/") && !b.startsWith("//") ? b : "");

async function who() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canMergeCustomers(session)) redirect("/?denied=customers");
  return session;
}

/** Merge one customer into the other, from /merge. */
export async function mergeCustomersAction(f: FormData) {
  const session = await who();
  const a = str(f, "a"), b = str(f, "b"), keep = str(f, "keep"), back = safeBack(str(f, "back"));
  const drop = keep === a ? b : keep === b ? a : "";
  const page = `/merge?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}${back ? `&back=${encodeURIComponent(back)}` : ""}`;
  if (!keep || !drop) redirect(`${page}&error=${encodeURIComponent("Pick which one to keep.")}`);
  let done: { keptName: string; mergedName: string } | null = null;
  try { done = await mergeCustomers(keep, drop, session.user.id, { mayWork: canMergeWithWork(session) }); }
  catch (e) { redirect(`${page}&error=${encodeURIComponent((e as Error).message)}`); }
  for (const p of ["/customers", "/new-leads", "/pipeline", "/schedule", "/texts", "/quotes", "/jobs", "/invoices"]) revalidatePath(p, "layout");
  const msg = encodeURIComponent(`${done!.mergedName} → ${done!.keptName}`);
  // Back to where they came from (the Lead pipeline), else the kept customer's page if they can open it.
  if (back) redirect(`${back}${back.includes("?") ? "&" : "?"}merged=${msg}`);
  redirect(can(session.perms, "customers") ? `/customers/${keep}?merged=${msg}` : `/new-leads?merged=${msg}`);
}

/** "Not a duplicate": stop suggesting this pair. */
export async function notDuplicateAction(f: FormData) {
  const session = await who();
  const a = str(f, "a"), b = str(f, "b"), back = safeBack(str(f, "back"));
  if (a && b) await markNotDuplicate(a, b, session.user.id);
  revalidatePath("/new-leads", "layout");
  revalidatePath("/customers", "layout");
  redirect(back || (can(session.perms, "customers") ? `/customers/${a}` : "/new-leads"));
}
