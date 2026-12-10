/** A Gallery style's matching words (Settings > Gallery), shared by the style finder and the details finder. */
export type StyleWords = { key: string; keywords: string };

const words = (s: StyleWords) => s.keywords.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);
/** Every style whose words appear in the text (unlike warranty, a job can be several styles). */
export function stylesInText(text: string, styles: StyleWords[]) {
  const t = text.toLowerCase();
  return styles.filter((s) => words(s).some((w) => t.includes(w))).map((s) => s.key);
}
