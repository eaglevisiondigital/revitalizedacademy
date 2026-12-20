-- Read-only staging contract check. This reads routine metadata only.
-- A match still requires a signed-in check of both editions and their answers.
select p.oid::regprocedure as reader,
       strpos(p.prosrc, 'mk4_edition') > 0 as references_edition,
       strpos(p.prosrc, 'health92') > 0
         and strpos(p.prosrc, 'health123') > 0
         and strpos(p.prosrc, 'discovery62') > 0 as references_all_three_keys
from pg_catalog.pg_proc p
where p.oid = to_regprocedure('private.review_member_profile(text,uuid,jsonb)');
