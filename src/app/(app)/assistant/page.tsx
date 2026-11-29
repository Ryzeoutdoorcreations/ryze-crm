import { requireAccess } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { AssistantChat } from "@/components/assistant-chat";
import { naturalVoiceReady } from "@/lib/ai/voice";

export const metadata = { title: "Ryze AI" };

/** Starter questions that fit what this person's role can see. */
function suggestionsFor(perms: Parameters<typeof can>[0], ownOnly: boolean, crew: boolean) {
  const out: string[] = [];
  if (crew) out.push("What jobs do I have this week?", "What's the work order for my next job?");
  if (can(perms, "scheduling")) out.push(ownOnly ? "What appointments do I have tomorrow?" : "Which appointments tomorrow still need a rep?");
  if (can(perms, "leads")) out.push("How do I book a new lead?");
  if (can(perms, "pipeline")) out.push(ownOnly ? "Which of my deals are stuck?" : "How many deals are in Follow-Up?");
  if (can(perms, "sales_performance")) out.push("Who's leading in sales this month?");
  if (can(perms, "quotes")) out.push("Which quotes were sent but not signed this week?");
  if (can(perms, "production")) out.push("What installs are scheduled this week?");
  if (can(perms, "financials") && !ownOnly) out.push("How much is owed on open invoices?");
  out.push("What's on my task list?");
  return out.slice(0, 5);
}

export default async function AssistantPage() {
  const { user, perms } = await requireAccess("ai");
  const crew = !can(perms, "production") && can(perms, "projects") && !!user.crewMember;
  return <AssistantChat userId={user.id} firstName={user.name.split(" ")[0]} suggestions={suggestionsFor(perms, user.role.ownRecordsOnly, crew)} naturalVoice={naturalVoiceReady()} />;
}
