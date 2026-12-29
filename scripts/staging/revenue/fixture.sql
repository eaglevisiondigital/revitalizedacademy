-- Synthetic examples for the three UTC windows containing 26 December 2026.
-- The enclosing installation transaction sets UTC and creates an empty schema.
set local timezone='UTC';
insert into revenue26.members values
  (1,'2026-01-01'),(2,'2026-01-01'),(3,'2026-01-01'),(4,'2025-01-01'),
  (5,'2026-12-02'),(6,'2026-12-21'),(7,'2026-12-26'),(8,'2026-12-27'),
  (9,'2027-01-01'),(10,'2026-02-01'),(11,'2026-03-01'),
  (12,'2026-12-31 23:59:59.999999'),(13,'2026-12-06');

insert into revenue26.subscriptions select contact+100,contact from revenue26.members;
insert into revenue26.terms values
  (101,'2026-01-01',1,null),(102,'2026-01-01',3,null),
  (103,'2026-01-01',6,null),(104,'2025-01-01',12,null),
  (105,'2026-12-02',1,null),(106,'2026-12-21',1,null),(106,'2026-12-26 07:00',3,null),
  (107,'2026-12-26',6,null),(108,'2026-12-27',12,null),(109,'2027-01-01',1,null),
  (110,'2026-02-01',1,'2026-12-26'),(111,'2026-03-01',3,'2026-12-26 10:00'),
  (112,'2026-12-31 23:59:59.999999',1,null),(113,'2026-12-06',1,'2026-12-20');

insert into revenue26.invoices values
  (1,1,9900,'2026-11-30',null),(2,1,26700,'2026-12-26 11:00',null),
  (3,2,47400,'2026-12-26','2026-12-30'),(4,3,82800,'2026-12-26',null),
  (5,4,9900,'2026-12-21',null),(6,4,26700,'2026-12-02',null),
  (7,4,9900,'2026-12-02',null),(8,1,26700,null,null),
  (9,3,82800,'2026-12-31',null),(10,1,9900,'2027-01-01',null);

insert into revenue26.postings(id,contact,posted_at,kind,cents,invoice) values
  (1,1,'2026-12-02','receipt',2900,1),(2,1,'2026-12-26','receipt',7000,1),
  (3,1,'2026-12-26 15:00','receipt',10000,2),(4,1,'2026-12-27','receipt',16700,2),
  (5,3,'2026-12-26 17:00','receipt',82800,4),(6,4,'2026-12-25','receipt',9900,5),
  (7,4,'2026-12-04','receipt',26700,6),(8,4,'2026-12-23','receipt',3000,7),
  (9,4,'2026-12-31','receipt',6900,7);

insert into revenue26.postings(id,contact,posted_at,kind,cents) values
  (10,5,'2026-12-02','sale',9900),(11,6,'2026-12-21','sale',9900),
  (12,7,'2026-12-26','sale',47400),(13,5,'2026-12-26 08:00','sale',9900),
  (14,8,'2026-12-27','sale',82800),(15,12,'2026-12-31 23:59:59.999999','sale',9900),
  (16,9,'2027-01-01','sale',9900);
insert into revenue26.postings(id,contact,posted_at,kind,cents,original) values
  (17,5,'2026-12-23','refund',1200,10),(18,6,'2026-12-26','refund',5000,11),
  (19,5,'2026-12-26 09:00','void',9900,13),(20,8,'2026-12-31','refund',1000,14);

-- Two failures on one cycle count twice but recover once. The earlier
-- failure on subscription 103 belongs to a different cycle.
insert into revenue26.declines values
  (1,101,12,'2026-12-19'),(2,101,12,'2026-12-22'),(3,102,4,'2026-12-26'),
  (4,104,2,'2026-12-26'),(5,104,2,'2026-12-29'),(6,110,11,'2026-12-16'),
  (7,103,1,'2026-12-01');
insert into revenue26.postings(id,contact,posted_at,kind,cents,subscription,cycle) values
  (21,1,'2026-12-26 13:00','renewal',9900,101,12),(22,2,'2026-12-27','renewal',26700,102,4),
  (23,3,'2026-12-26 18:00','renewal',47400,103,2),(24,4,'2026-12-31','renewal',82800,104,2),
  (25,10,'2026-12-21','renewal',9900,110,11),(26,11,'2026-12-04','renewal',26700,111,3);
