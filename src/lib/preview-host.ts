/**
 * True on a developer's computer and on Netlify's test copies of a pull request (deploy-preview-388--ryzecrm.netlify.app),
 * never on ryzeos.net or ryzecrm.netlify.app. For screens that must not exist on the live site until David approves them.
 */
export function isPreviewHost(host: string | null | undefined) {
  const h = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  return h === "localhost" || h === "127.0.0.1" || /^deploy-preview-\d+--ryzecrm\.netlify\.app$/.test(h);
}
