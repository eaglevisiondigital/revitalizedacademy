-- Read-only operator check for ONE original Founder TEST document.
-- Exclude review edits, raw answers, grants, actor IDs and all narrative text.
-- The private runtime reader must still authorize access to any API output.
SELECT d.scores,
       ARRAY(SELECT m[1]::int FROM regexp_matches(d.plan, '^Day ([0-9]{1,2}):', 'gn') m) AS days,
       ARRAY(SELECT m[1]::int FROM regexp_matches(d.plan,
         '^Day ([0-9]{1,2}): (?:MILESTONE|END GOAL)', 'gn') m) AS reviews,
       (SELECT count(*)::int FROM regexp_matches(d.body, '^Your answers:', 'gn')) AS sections,
       (SELECT count(*)::int FROM regexp_matches(d.body, '^How we review:', 'gn')) AS followups,
       (r.report_id IS NOT NULL AND r.active) AS requested,
       EXISTS (SELECT FROM rva_v4_test.grants g JOIN rva_v4_test.founders f ON f.actor=g.actor
               WHERE g.report_id=r.report_id AND g.revision=r.revision AND g.active
                 AND f.active AND g.can_generate AND g.expires_at>clock_timestamp()) AS granted,
       EXISTS (SELECT FROM rva_v4_test.member_snapshots s
               WHERE s.report_id=r.report_id AND s.revision=r.revision AND s.active
                 AND s.projection_digest=r.projection_digest AND s.expires_at>clock_timestamp()) AS staged,
       r.revision, a.document_hash AS api_hash, r.calibration_digest,
       CASE WHEN a.document_hash IS NOT NULL THEN r.calibration_bytes::jsonb->>'runtimeDigest' END AS runtime_digest
FROM public.rva_v4_test_case_drafts d
JOIN rva_v4_test.case_generation_receipts c USING (report_id)
LEFT JOIN LATERAL (
  SELECT * FROM rva_v4_test.requests q WHERE q.report_id=d.report_id
  ORDER BY q.revision DESC LIMIT 1
) r ON true
LEFT JOIN rva_v4_test.drafts a ON a.report_id=r.report_id AND a.revision=r.revision
WHERE d.report_id=$1 AND d.document_hash=$2 AND d.source_sha256=$3 AND d.method_sha256=$4
  AND d.member_release='held' AND d.corpus_sha256=$5
  AND c.receipt->>'report_id'=d.report_id::text AND c.receipt->>'member_release'='held'
  AND c.receipt->>'source_sha256'=d.source_sha256
  AND c.receipt->>'scoring_method_sha256'=d.method_sha256
  AND c.receipt->>'manifest_sha256'=d.corpus_sha256
  AND c.receipt->>'archive_sha256'=$6 AND c.receipt->>'manifest_records_verified'=$7
