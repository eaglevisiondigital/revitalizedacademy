-- Read only on TEST (ferlxtisjxdvkjkgkqiy). Keep the result private.
-- Include the series placements, excluding their repeated Holistic Clarity entries.
select jsonb_agg(jsonb_build_object(
  'course', c.title, 'title', l.title, 'guid', l.media_url, 'source_guid', s.media_url
) order by c.title) as recordings
from public.learning_lessons l
join public.learning_modules m on m.id = l.module_id
join public.learning_courses c on c.id = m.course_id
join public.learning_lessons s on s.id::text = l.metadata->>'source_lesson'
where s.title = l.title and s.media_url = l.media_url and s.status = 'published'
  and l.lesson_key = 'bunny-' || l.media_url
  and s.metadata->>'library' = '838059'
  and m.active and c.status = 'published' and l.status = 'published'
  and l.metadata->>'library' = '838059'
  and (c.course_key, l.title) in (
    ('recordings-838059-audit-13', 'TGIM 1 Consistency Is the Key to Winning'),
    ('recordings-838059-audit-14', 'Matcha Mornings 001 How To Regulate Your Emotions'),
    ('recordings-838059-audit-15', 'Introduction To Establish Her - July 6th 2024'),
    ('recordings-838059-audit-16', 'What Do You Appreciate Most About Your Partner - Nov 5th 2025'),
    ('recordings-838059-audit-17', 'How To Poop Healthy - Nov 12th 2025')
  );
