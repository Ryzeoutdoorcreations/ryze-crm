// David's December 2026 events-team list (sent 2026-12-03). His sheet was laid out on the 2025 calendar, and he chose
// "same weekdays this year", so every date is one day earlier than written (Sat 12/13/25 → Sat 12/12/26).
// `cost` is what each row costs; `split: true` means the cost is a total shared across its dates.
export type DecemberEvent = { name: string; days: [string, string][]; cost: number; split?: boolean; venue?: string; street?: string; city?: string; zip?: string };

const d = (day: number) => `2026-12-${String(day).padStart(2, "0")}`;
const each = (...days: number[]) => days.map((n) => [d(n), d(n)] as [string, string]);

export const DECEMBER_2026_EVENTS: DecemberEvent[] = [
  { name: "Holiday Fair and Marketplace", days: each(12), cost: 120 },
  { name: "Riparian After Dark", days: [[d(11), d(13)], [d(18), d(20)]], cost: 800, split: true, venue: "Riparian Preserve at Water Ranch", street: "2757 E Guadalupe Rd", city: "Gilbert", zip: "85234" },
  { name: "Sun City West Friday Market", days: each(4, 11, 18, 25), cost: 160, city: "Sun City West" },
  { name: "Vistancia Market", days: each(20), cost: 50, city: "Peoria" },
  { name: "North Scottsdale Market", days: each(6), cost: 50, city: "Scottsdale" },
  { name: "Sonoran Foothills Market", days: each(13), cost: 50, city: "Phoenix" },
  { name: "Goodyear First Friday", days: each(5), cost: 144.06, city: "Goodyear" },
  { name: "Fountain Hills Farmers Market", days: each(2, 9, 16, 23, 30), cost: 500, street: "16831 E Avenue of the Fountains", city: "Fountain Hills", zip: "85268" },
  { name: "Breakfast with Santa", days: each(12), cost: 25 },
  { name: "Masik Tas", days: [[d(18), d(20)]], cost: 215.26 },
  { name: "Copa Farmers Market", days: each(6, 20), cost: 100, split: true },
  { name: "Promenade Casa Grande", days: each(5, 12, 19), cost: 120, venue: "Promenade at Casa Grande", city: "Casa Grande", zip: "85194" },
  { name: "Litchfield Farmers Market", days: each(5, 19, 26), cost: 75, city: "Litchfield Park" },
  { name: "Surprise Farmers Market", days: each(6, 13, 20, 27), cost: 100, city: "Surprise" },
  { name: "Tumblewood Tree Lighting", days: each(5), cost: 200 },
  { name: "Sunland Village Farmers Market", days: each(16), cost: 36, city: "Mesa" },
  { name: "First Friday Roosevelt Row", days: each(4), cost: 159.73, venue: "Roosevelt Row", city: "Phoenix" },
  { name: "Mesa Christmas Market", days: [[d(11), d(13)]], cost: 270, city: "Mesa" },
];

/** One row per event day range, with each row's share of the cost (cents rounded, remainder on the first). */
export function decemberEventRows() {
  return DECEMBER_2026_EVENTS.flatMap((e) => {
    const n = e.days.length;
    const cents = Math.round(e.cost * 100);
    const share = e.split ? Math.floor(cents / n) : cents;
    return e.days.map(([startDay, endDay], i) => ({
      name: e.name, startDay, endDay, cost: (e.split && i === 0 ? cents - share * (n - 1) : share) / 100,
      venue: e.venue ?? null, street: e.street ?? null, city: e.city ?? null, zip: e.zip ?? null,
    }));
  });
}
