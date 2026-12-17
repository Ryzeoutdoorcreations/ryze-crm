// Stand-in for Google's token endpoint and the Google Ads REST API. Logs every request it gets.
import http from "node:http";
import fs from "node:fs";
const log = [];
const idToken = "x." + Buffer.from(JSON.stringify({ email: "ads-owner@example.test" })).toString("base64url") + ".y";
const send = (res, code, body) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    log.push({ method: req.method, url: req.url, body, devToken: req.headers["developer-token"] ?? null, login: req.headers["login-customer-id"] ?? null, auth: !!req.headers.authorization });
    fs.writeFileSync("/tmp/e2e/requests.json", JSON.stringify(log, null, 1));
    if (req.url === "/token") {
      const p = new URLSearchParams(body);
      if (p.get("grant_type") === "authorization_code" && p.get("code") === "good-code")
        return send(res, 200, { access_token: "at-1", refresh_token: "rt-1", expires_in: 3599, scope: "https://www.googleapis.com/auth/adwords", id_token: idToken });
      if (p.get("grant_type") === "refresh_token") return send(res, 200, { access_token: "at-2", expires_in: 3599 });
      return send(res, 400, { error: "invalid_grant" });
    }
    if (req.method === "GET" && req.url === "/v26/customers:listAccessibleCustomers") return send(res, 200, { resourceNames: ["customers/1234567890", "customers/5550001111"] });
    const m = req.url.match(/^\/v26\/customers\/(\d+)\/googleAds:search$/);
    if (req.method === "POST" && m) {
      const q = JSON.parse(body).query;
      if (/FROM customer$/.test(q)) return send(res, 200, { results: [{ customer: { id: m[1], descriptiveName: "Ryze Outdoor Creations", timeZone: "America/Phoenix", currencyCode: "USD" } }] });
      if (/FROM local_services_lead/.test(q)) return send(res, 200, { results: [
        { localServicesLead: { id: "lsa-1", leadType: "PHONE_CALL", leadStatus: "ACTIVE", leadCharged: true, creationDateTime: "2026-12-10 10:15:00", contactDetails: { phoneNumber: "+14805550101", consumerName: "Pat Test" }, campaign: `customers/${m[1]}/campaigns/22` } },
        { localServicesLead: { id: "lsa-2", leadType: "MESSAGE", leadStatus: "WIPED_OUT", leadCharged: true, creationDateTime: "2026-12-11 14:00:00", creditDetails: { creditState: "CREDITED", creditStateLastUpdateDateTime: "2026-12-12 09:00:00" }, contactDetails: { phoneNumber: "+16025550199" }, campaign: `customers/${m[1]}/campaigns/22` } },
        { localServicesLead: { id: "lsa-3", leadType: "BOOKING", leadStatus: "NEW", leadCharged: false, creationDateTime: "2026-12-12 08:00:00", contactDetails: { email: "z@example.test" }, campaign: `customers/${m[1]}/campaigns/22` } },
      ] });
      if (/FROM campaign/.test(q)) {
        const pageToken = JSON.parse(body).pageToken;
        if (!pageToken) return send(res, 200, { nextPageToken: "p2", results: [
          { segments: { date: "2026-12-10" }, campaign: { id: "22", name: "Local Services - Phoenix", advertisingChannelType: "PERFORMANCE_MAX" }, metrics: { costMicros: "175000000", clicks: "0", impressions: "0" } },
          { segments: { date: "2026-12-10" }, campaign: { id: "33", name: "Search - Turf", advertisingChannelType: "SEARCH" }, metrics: { costMicros: "41250000", clicks: "18", impressions: "950", conversions: 3 } },
        ] });
        return send(res, 200, { results: [ { segments: { date: "2026-12-11" }, campaign: { id: "33", name: "Search - Turf", advertisingChannelType: "SEARCH" }, metrics: { costMicros: "38500000", clicks: "15", impressions: "800" } } ] });
      }
    }
    send(res, 404, { error: { message: "not in fake" } });
  });
}).listen(4555, "127.0.0.1", () => console.log("fake google on 4555"));
