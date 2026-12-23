-- Only for the isolated staging fixture. Do not place this file in migrations.
-- Already applied. The private TEST export replaces [] only in a private session.
do $mapping$
declare
  inventory constant jsonb := '[]'::jsonb;
  matched integer;
  changed integer;
begin
  if jsonb_array_length(inventory) is distinct from 5 or
     (select count(distinct guid) from jsonb_to_recordset(inventory) r(guid uuid)) <> 5 then
    raise exception 'Expected five distinct TEST recordings';
  end if;
  with expected (course_key, lesson_key, title) as (
    values
      ('tgim', 'lesson-89', 'TGIM 1 Consistency Is the Key to Winning'),
      ('matcha-mornings', 'lesson-90', 'Matcha Mornings 001 How To Regulate Your Emotions'),
      ('establish-her', 'lesson-91', 'Introduction To Establish Her - July 6th 2024'),
      ('partners-and-spouses', 'lesson-92', 'What Do You Appreciate Most About Your Partner - Nov 5th 2025'),
      ('additional-classes', 'lesson-93', 'How To Poop Healthy - Nov 12th 2025')
  ), recordings as (
    select course, title, 'https://iframe.mediadelivery.net/embed/838059/' || guid::text as url
    from jsonb_to_recordset(inventory) as r(course text, title text, guid uuid, source_guid uuid)
    where guid = source_guid
  ), targets as (
    select l.id, r.url
    from expected e
    join recordings r on r.title = e.title
    join public.learning_lessons l on l.lesson_key = e.lesson_key and l.title = e.title
    join public.learning_modules m on m.id = l.module_id and m.active
    join public.learning_courses c on c.id = m.course_id and c.course_key = e.course_key and c.title = r.course
    where c.status = 'published' and l.status = 'published' and l.lesson_type = 'video'
      and l.metadata @> '{"source":"rva-staging-20261220-411","synthetic":true,"source_file":"394/playback-walk"}'
      and (l.media_url is null or l.media_url = r.url)
    for update of l
  ), applied as (
    update public.learning_lessons l
    set media_url = t.url, updated_at = now()
    from targets t
    where l.id = t.id and l.media_url is null
    returning l.id
  )
  select (select count(distinct id) from targets), count(*) into matched, changed from applied;
  if matched <> 5 then
    raise exception 'Staging recording set changed. All updates cancelled.';
  end if;
  raise notice '% new bindings', changed;
end
$mapping$;
