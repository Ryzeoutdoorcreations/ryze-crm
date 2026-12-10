"use client";
import { usePathname } from "next/navigation";
import { ConversationPlaceholder } from "@/components/chat/conversation";

/** A tapped conversation opens right away (its name, and its messages if it was opened before) while the latest loads. */
export default function Loading() {
  const id = usePathname().match(/^\/messages\/([^/]+)/)?.[1];
  return <ConversationPlaceholder id={id} />;
}
