/** Customer-facing: always the light look, even for a team member who uses dark mode. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className="theme-light theme-light-page contents">{children}</div>;
}
