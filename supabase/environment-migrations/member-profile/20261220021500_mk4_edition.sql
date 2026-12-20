begin;
-- Original profiles remain edition 1. The first version-aware save pins
-- edition 2 only when no earlier version of these questions has been answered.
alter table private.mk4_profiles add column mk4_edition smallint
  check (mk4_edition in (1,2));
do $migration$
declare
  definition text := pg_get_functiondef('private.review_member_profile(text,uuid,jsonb)'::regprocedure);
  before_save constant text := $old$profile := private.mk4_intake('save',null,payload);$old$;
  before_return constant text := $old$return profile||jsonb_build_object('carried',carried);$old$;
begin
  if strpos(definition,before_save)=0 or strpos(definition,before_return)=0 then
    raise exception 'Review the installed MK4 save and read paths before applying this migration';
  end if;
  definition := replace(definition,before_save,$new$
    declare
      pinned smallint;
      requested smallint := coalesce((payload->>'mk4_edition')::smallint,1);
    begin
      select mk4_edition into pinned from private.mk4_profiles where contact_id=cid;
      if pinned is null and (profile->'answers') ?| array['health92','health123','discovery62'] then
        pinned := 1;
      end if;
      if requested not in (1,2) or pinned is distinct from requested and pinned is not null then
        raise exception 'Reload this questionnaire' using errcode='40001';
      end if;
      profile := private.mk4_intake('save',null,payload-'mk4_edition');
      update private.mk4_profiles set mk4_edition=requested where contact_id=cid and mk4_edition is null;
    end;
  $new$);
  definition := replace(definition,before_return,$new$
    return profile||jsonb_build_object('carried',carried,'mk4_edition',
      coalesce((select mk4_edition from private.mk4_profiles where contact_id=cid),
        case when (profile->'answers') ?| array['health92','health123','discovery62'] then 1 else 2 end));
  $new$);
  execute definition;
end
$migration$;
commit;
