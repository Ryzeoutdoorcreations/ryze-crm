/** How many tabs (not counting AXIS and More) fit in the bottom bar: phones, iPads/small laptops (md), desktops (lg). */
export const BAR_TABS = { base: 3, md: 5, lg: 7 } as const;

/**
 * David 2026-12-05: AXIS sits at the true center of the bottom bar on every screen. For each screen size this takes
 * an odd number of the other tabs (so with More there are as many buttons right of AXIS as left of it) and returns
 * where each goes: `slot` is its position in the bar (AXIS's slot is `axis`), or null when it's hidden at that size.
 */
export function barLayout(others: number) {
  const tier = (max: number) => {
    let shown = Math.min(others, max);
    if (shown % 2 === 0) shown = Math.max(shown - 1, 0);
    const left = Math.ceil(shown / 2);
    return { axis: left, slots: Array.from({ length: others }, (_, i) => (i >= shown ? null : i < left ? i : i + 1)) };
  };
  return { base: tier(BAR_TABS.base), md: tier(BAR_TABS.md), lg: tier(BAR_TABS.lg) };
}
