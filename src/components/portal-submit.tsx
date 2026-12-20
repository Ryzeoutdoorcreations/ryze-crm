"use client";
import { useFormStatus } from "react-dom";

/** Portal form button that greys out while the form is sending, so a second tap can't send it again. */
export function PortalSubmit({ className, children, busy = "Sending…" }: { className?: string; children: React.ReactNode; busy?: string }) {
  const { pending } = useFormStatus();
  return <button disabled={pending} aria-busy={pending} className={`${className ?? ""} disabled:opacity-60`}>{pending ? busy : children}</button>;
}
