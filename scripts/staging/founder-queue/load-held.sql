-- TEST only. Supply the reviewed report UUID and document hash privately
-- as transaction-local rva.report and rva.document settings before this block.
-- One import, no upsert. Duplicate imports fail without replacing history.
do $$
declare
  draft public.rva_v4_test_case_drafts;
  is_proof boolean;
begin
  select * into strict draft from public.rva_v4_test_case_drafts
    where report_id=current_setting('rva.report')::uuid and member_release='held'
      and document_hash=current_setting('rva.document') for share;
  if (select count(*) from jsonb_object_keys(draft.scores))<>13 or
    (select array_agg(m[1]::int order by ord) from regexp_matches(draft.plan,'^Day ([0-9]+):','gn')
       with ordinality r(m,ord)) is distinct from array(select generate_series(1,40))
    then raise exception 'Check scores and days'; end if;
  foreach is_proof in array array[false,true] loop
    insert into private.roadmap_queue_cases values
      (draft.report_id,is_proof,draft.title,draft.document_hash,draft.member_release);
    insert into private.roadmap_queue_events(report_id,proof,sequence,version,kind,seat,reason,document)
      values(draft.report_id,is_proof,1,1,'original','Founder TEST','Saved V4.0 Roadmap. Member release held.',
        jsonb_build_object('body',draft.body,'plan',draft.plan,'scores',draft.scores,'stage','','q92','','q123',''));
  end loop;
  insert into private.roadmap_queue_access(report_id,proof,reviewer,seat,expires_at)
    select g.report_id,false,g.reviewer,
      case g.seat when 'Justyn' then 'Justyn Oliver' when 'Elle' then 'Elle Sherwood' end,g.expires_at
    from public.rva_v4_test_case_reviewers g join auth.users u on g.reviewer=u.id
    where report_id=draft.report_id and active and expires_at>now()
      and lower(trim(u.email))=lower(g.seat)||'@revitalizedacademy.com';
  if (select count(*) from private.roadmap_queue_access where report_id=draft.report_id and not proof)<>2
    then raise exception 'Check founder grants'; end if;
end $$;
