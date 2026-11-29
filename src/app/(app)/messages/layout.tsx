import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { chatAccess, summaries } from "@/lib/chat";
import { MessagesShell } from "@/components/chat/messages-shell";

export const metadata = { title: "Messages" };

export default async function MessagesLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  if (!s) redirect("/login");
  const a = await chatAccess(s);
  if (!a.allowed) redirect("/?denied=messages");
  const { channels, total } = await summaries(s, a);
  return <MessagesShell initial={channels} initialTotal={total} canCreate={a.createChannels}>{children}</MessagesShell>;
}
