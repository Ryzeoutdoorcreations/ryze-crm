// David's December 2026 events-team list (sent 2026-12-03 9:17 AM Arizona), with what each costs, for cost per lead.
// A row with several dates (weekly markets, multi-weekend shows) has one cost for the month, split evenly across its dates.
export type DecemberEvent = { name: string; days: [string, string][]; cost: number; venue?: string; street?: string; city?: string; zip?: string };

const d = (day: number) => `2026-12-${String(day).padStart(2, "0")}`;
const on = (...days: number[]) => days.map((n) => [d(n), d(n)] as [string, string]);
const SATURDAYS = on(5, 12, 19, 26), SUNDAYS = on(6, 13, 20, 27), WEDNESDAYS = on(2, 9, 16, 23, 30);

export const DECEMBER_2026_EVENTS: DecemberEvent[] = [
  { name: "Candy Cane Lane", days: [[d(11), d(12)]], cost: 310 },
  { name: "Brews with the Bravest", days: on(12), cost: 205 },
  { name: "Holiday Fair & Marketplace", days: on(12), cost: 120 },
  { name: "City of Peoria Holiday Fest", days: on(12), cost: 65, city: "Peoria" },
  { name: "Goodyear Ballpark Market", days: on(13), cost: 250, venue: "Goodyear Ballpark", street: "1933 S Ballpark Way", city: "Goodyear", zip: "85338" },
  { name: "Desert West Market", days: SATURDAYS, cost: 360 },
  { name: "Verde Vibes", days: on(18), cost: 220 },
  { name: "Playdates", days: on(15), cost: 220 },
  { name: "Moonlit Movies", days: on(4), cost: 220 },
  { name: "Girls Night Out", days: on(9), cost: 220 },
  { name: "Glitter on the Green", days: on(11), cost: 220 },
  { name: "Mesa Night Market", days: on(5), cost: 150, city: "Mesa" },
  { name: "Desert West DH Farms", days: SUNDAYS, cost: 375 },
  { name: "Made in AZ Market", days: on(6), cost: 100 },
  { name: "Peoria Night Market", days: on(18), cost: 150, city: "Peoria" },
  { name: "Flavor and Flair Market", days: on(5, 12, 19), cost: 180 },
  { name: "Sun City West Market", days: on(4, 11, 18), cost: 135, city: "Sun City West" }, // every Friday except Christmas
  { name: "North Scottsdale Market", days: on(6), cost: 50, city: "Scottsdale" },
  { name: "Vistancia Market", days: on(20), cost: 50, city: "Peoria" },
  { name: "FQ Story Historic Home & Garden Tour & Marketplace", days: on(5), cost: 100, venue: "FQ Story Historic District", city: "Phoenix" },
  { name: "Fairytale Finds Market", days: on(5), cost: 125 },
  { name: "Queen Creek Market", days: on(5, 12, 19), cost: 450, city: "Queen Creek" },
  { name: "State Farm First Friday", days: on(4), cost: 120 },
  { name: "Tumbleweed Tree Lighting", days: on(5), cost: 50, venue: "Tumbleweed Park", city: "Chandler" },
  { name: "Melrose First Friday", days: on(4), cost: 40.11, venue: "Melrose District", city: "Phoenix" },
  { name: "Yule Ball", days: on(26), cost: 40.11 },
  { name: "Labyrinth Masquerade Ball", days: on(31), cost: 40.11 },
  { name: "Neon Moon Market", days: SATURDAYS, cost: 240 },
  { name: "Boots Under The Moon", days: on(12), cost: 60 },
  { name: "Marana AFW", days: on(5, 12), cost: 40, city: "Marana" },
  { name: "Dove Mountain Market", days: on(12), cost: 20, city: "Marana" },
  { name: "Ahwatukee First Friday", days: on(4), cost: 50, city: "Phoenix" },
  { name: "Grand Surprise Market", days: on(10), cost: 40, city: "Surprise" },
  { name: "Copa Farmers Market", days: SUNDAYS, cost: 200 },
  { name: "Fountain Hills Farmers Market", days: WEDNESDAYS, cost: 400, street: "16831 E Avenue of the Fountains", city: "Fountain Hills", zip: "85268" },
  { name: "Avondale Employee Network", days: on(2), cost: 175, city: "Avondale" },
  { name: "Surprise Farmers Market", days: SUNDAYS, cost: 100, city: "Surprise" },
  { name: "Litchfield Farmers Market", days: SATURDAYS, cost: 75, city: "Litchfield Park" },
];

/** One row per event date range, each with its share of the row's cost (whole cents; any leftover cent on the first date). */
export function decemberEventRows() {
  return DECEMBER_2026_EVENTS.flatMap((e) => {
    const n = e.days.length, cents = Math.round(e.cost * 100), share = Math.floor(cents / n);
    return e.days.map(([startDay, endDay], i) => ({
      name: e.name, startDay, endDay, cost: (i === 0 ? cents - share * (n - 1) : share) / 100,
      venue: e.venue ?? null, street: e.street ?? null, city: e.city ?? null, zip: e.zip ?? null,
    }));
  });
}
