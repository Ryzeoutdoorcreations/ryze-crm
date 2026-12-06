import { PracticeCoach } from "@/components/tutorial/practice-coach";

/** Customer-facing: always the light look, even for a team member who uses dark mode. */
export default function Layout({ children }: { children: React.ReactNode }) {
  // A rep presenting during a "Train now" practice run keeps their training steps here.
  return <div className="theme-light theme-light-page contents">{children}<PracticeCoach /></div>;
}
