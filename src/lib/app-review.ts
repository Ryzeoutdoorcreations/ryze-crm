/**
 * Apple reviews every App Store version and needs a login to try the app. This one account is made by the deploy
 * (prisma/seed.ts) when APP_REVIEW_PASSWORD is set in Netlify. It's a Sales Rep, so it only sees its own (empty)
 * customers and deals, and it's kept out of the rep pickers and the leaderboard.
 */
export const APP_REVIEW_EMAIL = "appreview@ryzeos.net";
