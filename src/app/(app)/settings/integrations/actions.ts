"use server";
import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { sendText } from "@/lib/ringcentral";

export async function testTextAction(f: FormData) {
  const { user } = await requireAccess("settings", "edit");
  const to = String(f.get("to") ?? "");
  let q: string;
  try {
    await sendText(to, "Test from the Ryze CRM: texting is connected. 👍");
    await audit(user.id, "integration", "ringcentral", "test_text");
    q = `ok=${encodeURIComponent("Test text sent. Check your phone.")}`;
  } catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  redirect(`/settings/integrations?${q}`);
}
