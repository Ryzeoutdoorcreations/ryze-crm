-- Test-only deals for the Meta e2e (local database). Looks up the seeded "Meta" lead source by name.
insert into "Customer"(id,"displayName",phone,"updatedAt") values
 ('cust_m1','Mia Meta','(480) 555-0200',now()),('cust_m2','Max Meta','(480) 555-0201',now()),('cust_m3','Moe Meta','(480) 555-0202',now())
 on conflict do nothing;
insert into "Opportunity"(id,title,"customerId","stageId","updatedAt","createdAt","leadSourceId",campaign)
select v.id, v.title, v.cust, (select id from "PipelineStage" where pipeline='SALES' order by "order" limit 1), now(), v.at::timestamp, (select id from "LeadSource" where name='Meta'), v.campaign
from (values ('opp_m1','Mia Meta','cust_m1','2026-12-05 18:00:00','Turf leads'),('opp_m2','Max Meta','cust_m2','2026-12-06 18:00:00','Turf leads / ad 2'),('opp_m3','Moe Meta','cust_m3','2026-12-07 18:00:00',null)) as v(id,title,cust,at,campaign)
on conflict do nothing;
-- Typed December Meta spend that synced spend must replace (not add to).
insert into "MarketingSpend"(id,"leadSourceId",month,amount,"updatedAt") select 'ms_meta_dec', id, '2026-12', 999, now() from "LeadSource" where name='Meta' on conflict do nothing;
