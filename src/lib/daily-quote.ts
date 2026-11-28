import { getSetting } from "./settings";

/** Built-in quotes for the home page. Owners can replace them in Settings > Presentation (one per line: "quote | who said it"). */
export const BUILT_IN_QUOTES: [string, string][] = [
  ["The secret of getting ahead is getting started.", "Mark Twain"],
  ["Quality is not an act, it is a habit.", "Aristotle"],
  ["Well done is better than well said.", "Benjamin Franklin"],
  ["It always seems impossible until it's done.", "Nelson Mandela"],
  ["Whether you think you can or you think you can't, you're right.", "Henry Ford"],
  ["Coming together is a beginning, staying together is progress, and working together is success.", "Henry Ford"],
  ["The best way to predict the future is to create it.", "Peter Drucker"],
  ["Do what you can, with what you have, where you are.", "Theodore Roosevelt"],
  ["Believe you can and you're halfway there.", "Theodore Roosevelt"],
  ["Success is the sum of small efforts, repeated day in and day out.", "Robert Collier"],
  ["Great things are done by a series of small things brought together.", "Vincent van Gogh"],
  ["Opportunities don't happen. You create them.", "Chris Grosser"],
  ["Don't watch the clock; do what it does. Keep going.", "Sam Levenson"],
  ["Act as if what you do makes a difference. It does.", "William James"],
  ["Hard work beats talent when talent doesn't work hard.", "Tim Notke"],
  ["Either you run the day, or the day runs you.", "Jim Rohn"],
  ["Discipline is the bridge between goals and accomplishment.", "Jim Rohn"],
  ["Motivation is what gets you started. Habit is what keeps you going.", "Jim Rohn"],
  ["If you are not willing to risk the usual, you will have to settle for the ordinary.", "Jim Rohn"],
  ["The harder I work, the luckier I get.", "Samuel Goldwyn"],
  ["Your most unhappy customers are your greatest source of learning.", "Bill Gates"],
  ["Make every detail perfect and limit the number of details to perfect.", "Jack Dorsey"],
  ["The only place where success comes before work is in the dictionary.", "Vidal Sassoon"],
  ["Done is better than perfect.", "Sheryl Sandberg"],
  ["Start where you are. Use what you have. Do what you can.", "Arthur Ashe"],
  ["You miss 100% of the shots you don't take.", "Wayne Gretzky"],
  ["Talent wins games, but teamwork and intelligence win championships.", "Michael Jordan"],
  ["Excellence is not a skill, it's an attitude.", "Ralph Marston"],
  ["People don't care how much you know until they know how much you care.", "Theodore Roosevelt"],
  ["The way to get started is to quit talking and begin doing.", "Walt Disney"],
  ["Do your job so well that they can't ignore you.", "Steve Martin"],
  ["Every no gets you closer to a yes.", "Mark Cuban"],
  ["Small daily improvements over time lead to stunning results.", "Robin Sharma"],
  ["What you do today can improve all your tomorrows.", "Ralph Marston"],
  ["Pressure is a privilege.", "Billie Jean King"],
  ["Nothing will work unless you do.", "Maya Angelou"],
  ["The difference between ordinary and extraordinary is that little extra.", "Jimmy Johnson"],
  ["If it's important to you, you'll find a way.", "Ryan Blair"],
  ["Build something you're proud to put your name on.", "Ryze Outdoor Creations"],
  ["Leave every yard better than you found it.", "Ryze Outdoor Creations"],
];

/** The day number in Arizona, so the quote changes at local midnight. */
const azDay = (d = new Date()) => Math.floor((d.getTime() - 7 * 3_600_000) / 86_400_000);

export async function quoteOfTheDay(d = new Date()) {
  const own = (await getSetting("home.quotes")).split("\n").map((l) => l.split("|").map((x) => x.trim())).filter(([q]) => q) as [string, string?][];
  const list: [string, string?][] = own.length ? own : BUILT_IN_QUOTES;
  // Steps through the list in a shuffled-looking order, a new quote every day.
  const i = (azDay(d) * 7) % list.length;
  const [text, by] = list[i];
  return { text, by: by || null };
}
