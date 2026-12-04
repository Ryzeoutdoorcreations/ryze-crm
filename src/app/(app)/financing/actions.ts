"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { stripeSite } from "@/lib/stripe";
import { getSession } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { assertCustomer } from "@/lib/scope";
import { db } from "@/lib/db";
import { linkLoan, markInstallComplete, refreshLoan, sendApplication } from "@/lib/goodleap";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const safeBack = (b: string) => (b.startsWith("/") && !b.startsWith("//") ? b : "/");
const go = (back: string, k: "ok" | "error", msg: string): never => redirect(`${safeBack(back)}${back.includes("?") ? "&" : "?"}fin${k}=${encodeURIComponent(msg)}#financing`);

async function who(need: "link" | "install") {
  const session = await getSession();
  if (!session) redirect("/login");
  const ok = need === "link" ? can(session.perms, "financials", "create") || can(session.perms, "financials", "edit")
    : can(session.perms, "financials", "edit") || can(session.perms, "production", "edit");
  if (!ok) throw new Error("Your role can't do that.");
  return session;
}

export async function linkLoanAction(f: FormData) {
  const back = s(f, "back"); let msg = "";
  try {
    const session = await who("link");
    await assertCustomer(session, s(f, "customerId"));
    await linkLoan({ loanId: s(f, "loanId"), customerId: s(f, "customerId"), jobId: s(f, "jobId") || null }, session.user.id);
    msg = "GoodLeap loan linked.";
  } catch (e) { if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; go(back, "error", (e as Error).message); }
  go(back, "ok", msg);
}

export async function sendApplicationAction(f: FormData) {
  const quoteId = s(f, "quoteId"), back = `/quotes/${quoteId}`;
  let msg = "", link = "";
  try {
    const session = await who("link");
    const q = await db.quote.findUniqueOrThrow({ where: { id: quoteId }, select: { customerId: true } });
    await assertCustomer(session, q.customerId);
    const here = !!f.get("here");
    const r = await sendApplication({ quoteId, offerId: s(f, "offerId"), email: s(f, "email"), here,
      returnUrl: `${stripeSite(await headers())}/quotes/${quoteId}?finok=${encodeURIComponent("Back from GoodLeap. Its decision shows here within the hour, or tap Check now on the customer.")}#financing` }, session.user.id);
    if (here && r.link) link = r.link;
    msg = `GoodLeap emailed the application to ${s(f, "email")}.${r.link ? " The link is also on the customer's page." : ""}`;
  } catch (e) { if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; go(back, "error", (e as Error).message); }
  if (link) redirect(link);
  go(back, "ok", msg);
}

export async function refreshLoanAction(f: FormData) {
  const back = s(f, "back");
  const session = await who("link");
  const l = await db.financingLoan.findUniqueOrThrow({ where: { id: s(f, "id") } });
  await assertCustomer(session, l.customerId);
  await refreshLoan(l.id);
  go(back, "ok", "Checked GoodLeap.");
}

export async function installCompleteAction(f: FormData) {
  const back = s(f, "back");
  try {
    const session = await who("install");
    const l = await db.financingLoan.findUniqueOrThrow({ where: { id: s(f, "id") } });
    await assertCustomer(session, l.customerId);
    await markInstallComplete(l.id, session.user.id);
  } catch (e) { if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e; go(back, "error", (e as Error).message); }
  go(back, "ok", "Install complete sent to GoodLeap.");
}
