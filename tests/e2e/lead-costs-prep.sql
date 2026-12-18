-- Test-only setup for tests/e2e/google-ads-connect.cjs + tests/e2e/lead-costs.cjs on a FRESH local database
-- (prisma migrate deploy + prisma/seed.ts with SEED_OWNER_EMAIL=owner@example.test). lead-costs-seed.sql uses the stage
-- and lead source ids of the database it was written against; this gives a fresh database those same ids, and adds the
-- customer the connect script's phone match needs. Synthetic data only. Never run against a shared or live database.
-- Run BEFORE google-ads-connect.cjs; run lead-costs-seed.sql after it.
update "PipelineStage" set id = 'cmxr4dae3000r7dwfuf2bt7fh' where pipeline = 'SALES' and name = 'New Lead';
update "LeadSource" set id = 'cmxr4dai5005f7dwfsk2dmd2f' where name = 'Google LSA';
update "LeadSource" set id = 'cmxr4dai6005g7dwf36aspik5' where name = 'Meta';
insert into "Customer"(id,"displayName",phone,"updatedAt") values ('cust_pat','Pat Test','(480) 555-0101',now()) on conflict do nothing;
