"use server";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sendText } from "@/lib/texting";
import { renderEmail, sendEmail } from "@/lib/email";
import { syncProject } from "@/lib/arcsite";
import { pushUpcomingToSiro } from "@/lib/siro";
import { setSetting } from "@/lib/settings";

export async function goodleapCategoryAction(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  await setSetting("goodleap.categoryId", String(f.get("categoryId") ?? ""), user.id);
  redirect(`/settings/integrations?ok=${encodeURIComponent("GoodLeap install category saved.")}`);
}

export async function goodleapSubmitterAction(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const email = String(f.get("email") ?? "").trim().toLowerCase();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect(`/settings/integrations?error=${encodeURIComponent("Enter an email address.")}`);
  await setSetting("goodleap.submitterEmail", email, user.id);
  redirect(`/settings/integrations?ok=${encodeURIComponent("GoodLeap fallback user saved.")}`);
}

export async function testTextAction(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const to = String(f.get("to") ?? "");
  let q: string;
  try {
    await sendText(to, "Test from RyzeOS: texting is connected. 👍");
    await audit(user.id, "integration", "highlevel", "test_text");
    q = `ok=${encodeURIComponent("Test text sent. Check your phone.")}`;
  } catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  redirect(`/settings/integrations?${q}`);
}

export async function arcsitePullAction(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const raw = String(f.get("project") ?? "").trim();
  // Accept a bare ID or a pasted ArcSite link that ends in the project ID.
  const id = raw.match(/(\d{6,})\/?(?:[?#].*)?$/)?.[1] ?? raw;
  let q: string;
  try {
    if (!id) throw new Error("Paste the ArcSite project ID.");
    const res = await syncProject(id);
    await audit(user.id, "integration", "arcsite", "pull_project", { projectId: id });
    const done = res.find((r) => "quoteId" in r && r.quoteId);
    if (!done) throw new Error(res.map((r) => ("skipped" in r ? r.skipped : "")).filter(Boolean)[0] ?? "Nothing to pull.");
    redirect(`/quotes/${done.quoteId}`);
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    q = `error=${encodeURIComponent((e as Error).message)}`;
  }
  redirect(`/settings/integrations?${q}`);
}

export async function siroPushUpcomingAction() {
  const { user } = await requireAccess("settings", "edit");
  let q: string;
  try {
    const r = await pushUpcomingToSiro();
    await audit(user.id, "integration", "siro", "push_upcoming", { sent: r.sent, total: r.total });
    q = r.errors.length ? `error=${encodeURIComponent(`Sent ${r.sent} of ${r.total}. Siro said: ${r.errors[0]}`)}` : `ok=${encodeURIComponent(`Sent ${r.sent} upcoming appointment${r.sent === 1 ? "" : "s"} to Siro.`)}`;
  } catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  redirect(`/settings/integrations?${q}`);
}

export async function arcsiteOwnerAction(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  await setSetting("arcsite.projectOwner", String(f.get("owner") ?? "").trim(), user.id);
  redirect(`/settings/integrations?ok=${encodeURIComponent("ArcSite settings saved.")}`);
}

export async function testEmailAction(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const to = String(f.get("to") ?? "").trim();
  let q: string;
  try {
    const { html, text } = renderEmail({ greeting: "Hi,", paragraphs: ["This is a test from RyzeOS. Customer email is connected, and this is what customers will see."],
      button: { label: "Open RyzeOS", url: process.env.URL ?? "https://ryzeos.net" } });
    await sendEmail({ to, subject: "Test email from RyzeOS", html, text, replyTo: user.email });
    await audit(user.id, "integration", "email", "test_email");
    q = `ok=${encodeURIComponent(`Test email sent to ${to}. Check that inbox (and the spam folder).`)}`;
  } catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  redirect(`/settings/integrations?${q}`);
}
