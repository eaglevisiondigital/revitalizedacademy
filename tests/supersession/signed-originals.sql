-- Run on the same synthetic database immediately before the migration and after each proof stage.
-- Exclude only the new nullable relationship column from the cross-version logical digest.
-- Tuple identity and inserting transaction also catch an UPDATE which restores the previous values.
SELECT json_agg(json_build_object(
  'agreement', g.id,
  'row_location', g.ctid::text, 'row_version', g.xmin::text,
  'agreement_sha256', encode(sha256(convert_to((to_jsonb(g)-'supersedes_agreement_id')::text,'UTF8')),'hex'),
  'content_sha256', encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex'),
  'acceptance', a.id,
  'acceptance_location', a.ctid::text, 'acceptance_version', a.xmin::text,
  'acceptance_sha256', encode(sha256(convert_to(to_jsonb(a)::text,'UTF8')),'hex')
) ORDER BY g.contact_id)
FROM public.client_agreements g
JOIN public.agreement_acceptances a ON a.client_agreement_id=g.id
WHERE current_database() ~ '^rva_ss_browser_[a-z0-9_]+$'
  AND inet_server_addr()='127.0.0.1'::inet AND inet_client_addr()='127.0.0.1'::inet
  AND g.status='signed' AND g.signed_at IS NOT NULL AND a.accepted_terms
  AND (to_jsonb(g)->>'supersedes_agreement_id') IS NULL
  AND g.rendered_content_text LIKE 'SYNTHETIC TEST ONLY.%'
  AND g.contact_id IN ('4e8a3160-413d-40cf-a999-000000000001','4e8a3160-413d-40cf-a999-000000000004');
