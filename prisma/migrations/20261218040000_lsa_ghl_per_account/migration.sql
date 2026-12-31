-- LSA → GoHighLevel: rows are keyed by (Google Ads account, lead id) instead of lead id alone, so nothing assumes Google
-- lead ids are unique across accounts (2026-12-18). Swaps one unique index for a wider one; no data is changed.
DROP INDEX "LsaGhlSync_lsaLeadId_key";
CREATE UNIQUE INDEX "LsaGhlSync_accountId_lsaLeadId_key" ON "LsaGhlSync"("accountId", "lsaLeadId");
