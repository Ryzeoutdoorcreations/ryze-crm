/**
 * Emails a new teammate their RyzeOS login: the sign-in link, their email and a temporary password
 * (they must choose their own the first time they sign in). Used by Settings > Users, Settings > Crews
 * and the Events team page. The result is saved on the user so the Users page can show "sent" or why not.
 */
import "server-only";
import { db } from "./db";
import { getSetting } from "./settings";
import { emailReady, renderEmail, sendEmail, siteUrl } from "./email";

export type WelcomeResult = { sent: true; to: string } | { sent: false; reason: string };

export async function sendWelcomeEmail(userId: string, password: string, byUserId: string | null): Promise<WelcomeResult> {
  const [u, by, appLink, paperwork] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true, email: true, role: { select: { key: true, name: true } } } }),
    byUserId ? db.user.findUnique({ where: { id: byUserId }, select: { name: true, email: true } }) : null,
    getSetting("users.appLink"),
    db.onboardingSubmission.findFirst({ where: { userId, status: "pending" }, select: { packet: { select: { name: true } } } }),
  ]);
  let result: WelcomeResult;
  if (!(await emailReady())) result = { sent: false, reason: "Email isn't connected yet (Settings → Integrations → Email)." };
  else {
    const first = u.name.trim().split(/\s+/)[0] || "there";
    const login = `${siteUrl()}/login`;
    const what = u.role.key === "installer" ? "where you'll see your jobs and work orders"
      : u.role.key === "pergola_installer" ? "where you'll see your pergola installs, photos and work orders"
      : u.role.key === "event_staff" ? "where you'll clock in at events and see your hours" : "Ryze's team app";
    const app = appLink.trim()
      ? `On an iPhone or iPad? Get the RyzeOS app here: ${appLink.trim()}`
      : "On your phone? Open the link above in Safari, tap the Share button, then \"Add to Home Screen\" to keep RyzeOS one tap away.";
    const { html, text } = renderEmail({
      greeting: `Hi ${first},`,
      paragraphs: [`${by?.name ? `${by.name} set you up` : "You've been set up"} with a login for RyzeOS, ${what}. Here's how to sign in:`],
      details: [["Email", u.email], ["Temporary password", password]],
      button: { label: "Sign in to RyzeOS", url: login },
      after: [paperwork
        ? `The first time you sign in, you'll choose your own password, then fill out and e-sign your onboarding paperwork (${paperwork.packet.name}). Have your bank's routing and account numbers handy for direct deposit. It takes about 15 minutes, and RyzeOS opens up as soon as you're done.`
        : "The first time you sign in, you'll be asked to choose your own password.", app],
      signoff: "Welcome to the team,",
      footer: "If you weren't expecting this, you can ignore it.",
    });
    try {
      await sendEmail({ to: u.email, subject: "Your RyzeOS login", html, text, replyTo: by?.email });
      result = { sent: true, to: u.email };
    } catch (e) {
      result = { sent: false, reason: (e as Error).message.replace(/^Email: /, "") };
    }
  }
  await db.user.update({ where: { id: userId }, data: result.sent ? { welcomeEmailAt: new Date(), welcomeEmailError: null } : { welcomeEmailError: result.reason } });
  return result;
}
