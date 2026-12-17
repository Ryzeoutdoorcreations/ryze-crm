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
