-- Test-only data for the Lead sources / Lead costs check (local database).
insert into "LeadSource"(id,name,channel) values ('ls_gads','Google Ads','google') on conflict do nothing;
insert into "Customer"(id,"displayName",phone,"updatedAt") values
 ('cust_sam','Sam Search','(602) 555-0123',now()),('cust_meta1','Mia Meta','(480) 555-0200',now()),('cust_meta2','Max Meta','(480) 555-0201',now())
 on conflict do nothing;
insert into "Opportunity"(id,title,"customerId","stageId","updatedAt","createdAt","leadSourceId",campaign) values
 ('opp_pat','Pat Test','cust_pat','cmxr4dae3000r7dwfuf2bt7fh',now(),'2026-12-10 17:20:00','cmxr4dai5005f7dwfsk2dmd2f',null),
 ('opp_sam','Sam Search','cust_sam','cmxr4dae3000r7dwfuf2bt7fh',now(),'2026-12-10 18:00:00','ls_gads','Search - Turf / ad 3'),
 ('opp_mia','Mia Meta','cust_meta1','cmxr4dae3000r7dwfuf2bt7fh',now(),'2026-12-05 18:00:00','cmxr4dai6005g7dwf36aspik5','Meta · Boundless V2'),
 ('opp_max','Max Meta','cust_meta2','cmxr4dae3000r7dwfuf2bt7fh',now(),'2026-12-06 18:00:00','cmxr4dai6005g7dwf36aspik5','Meta · Boundless V2')
 on conflict do nothing;
insert into "MarketingSpend"(id,"leadSourceId",month,amount,"updatedAt") values
 ('ms1','cmxr4dai5005f7dwfsk2dmd2f','2026-12',500,now()),('ms2','cmxr4dai5005f7dwfsk2dmd2f','2026-11',300,now()),('ms3','cmxr4dai6005g7dwf36aspik5','2026-12',200,now())
 on conflict do nothing;
-- Matching checks (David 2026-12-17): one LSA lead must never be reused or given to a non-LSA deal.
insert into "Customer"(id,"displayName",phone,"updatedAt") values
 ('cust_dup','Dana Duplicate','(480) 555-0300',now()),('cust_nolead','Nora NoRecord','(480) 555-0301',now())
 on conflict do nothing;
insert into "Opportunity"(id,title,"customerId","stageId","updatedAt","createdAt","leadSourceId",campaign) values
 ('opp_dup1','Dana Duplicate','cust_dup','cmxr4dae3000r7dwfuf2bt7fh',now(),'2026-12-08 18:00:00','cmxr4dai5005f7dwfsk2dmd2f',null),
 ('opp_dup2','Dana Duplicate 2','cust_dup','cmxr4dae3000r7dwfuf2bt7fh',now(),'2026-12-09 18:00:00','cmxr4dai5005f7dwfsk2dmd2f',null),
 ('opp_nolead','Nora NoRecord','cust_nolead','cmxr4dae3000r7dwfuf2bt7fh',now(),'2026-12-09 19:00:00','cmxr4dai5005f7dwfsk2dmd2f',null)
 on conflict do nothing;
insert into "LsaLead"(id,"googleId","accountId","leadType",charged,"receivedAt",name,phone,"customerId") values
 ('lsa_t_dup','lsa-t-dup','1234567890','PHONE_CALL',true,'2026-12-08 17:00:00','Dana Duplicate','+14805550300','cust_dup'),
 ('lsa_t_mia','lsa-t-mia','1234567890','MESSAGE',true,'2026-12-05 17:00:00','Mia Meta','+14805550200','cust_meta1'),
 ('lsa_t_other','lsa-t-other','9999999999','PHONE_CALL',true,'2026-12-09 18:30:00','Old account','+14805550301','cust_nolead')
 on conflict do nothing;
-- One phone number, two customers: the lead is left unlinked and listed with why.
insert into "Customer"(id,"displayName",phone,"updatedAt") values
 ('cust_twin1','Tara Twin','(480) 555-0400',now()),('cust_twin2','Theo Twin','480-555-0400',now()) on conflict do nothing;
insert into "LsaLead"(id,"googleId","accountId","leadType",charged,"receivedAt",name,phone,"customerId") values
 ('lsa_t_twin','lsa-t-twin','1234567890','PHONE_CALL',false,'2026-12-12 17:00:00','T Twin','+14805550400',null) on conflict do nothing;
