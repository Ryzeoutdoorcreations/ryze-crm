import { redirect } from "next/navigation";

/** More › Training became Ryze Academy (David 2026-12-05). The walkthrough button lives on the Academy home now. */
export default function TrainingPage() {
  redirect("/academy");
}
