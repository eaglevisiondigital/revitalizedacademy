-- Bootstrap only on a dedicated, isolated TEST review database.
-- No Supabase migration, public RPC, browser role, grant seed or release path.
-- Provision the two verified Founder identities and case permissions separately.
BEGIN;
CREATE SCHEMA rva_v4_test;
REVOKE ALL ON SCHEMA rva_v4_test FROM PUBLIC;

CREATE TABLE rva_v4_test.founders (
  actor uuid PRIMARY KEY,
  seat text NOT NULL UNIQUE CHECK (seat IN ('Justyn', 'Elle')),
  active boolean NOT NULL DEFAULT false
);

-- The trusted operator pins the adopted bytes and independent revisions.
-- A session can only address a case by its opaque report_id.
CREATE TABLE rva_v4_test.requests (
  report_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  contact_id uuid NOT NULL,
  member_user uuid NOT NULL,
  source uuid,
  intake_revision integer NOT NULL CHECK (intake_revision > 0),
  assessment_revision integer NOT NULL CHECK (assessment_revision > 0),
  projection_digest text CHECK (projection_digest ~ '^[a-f0-9]{64}$'),
  calibration_bytes text NOT NULL,
  calibration_digest text NOT NULL CHECK (
    calibration_digest = encode(sha256(convert_to(calibration_bytes, 'UTF8')), 'hex')),
  active boolean NOT NULL DEFAULT false,
  PRIMARY KEY (report_id, revision),
  UNIQUE (report_id, revision, calibration_digest)
);

CREATE TABLE rva_v4_test.grants (
  id uuid PRIMARY KEY,
  actor uuid NOT NULL REFERENCES rva_v4_test.founders,
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  expires_at timestamptz NOT NULL,
  can_generate boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT false,
  FOREIGN KEY (report_id, revision) REFERENCES rva_v4_test.requests,
  UNIQUE (actor, report_id, revision),
  UNIQUE (id, report_id, revision)
);

-- One atomic insert retains both byte strings. There is no mutable approval
-- or issued state. These rows are never read by client_roadmap_issued_results.
CREATE TABLE rva_v4_test.drafts (
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  generated_by uuid NOT NULL,
  calibration_digest text NOT NULL,
  request_digest text NOT NULL CHECK (request_digest ~ '^[a-f0-9]{64}$'),
  source_digest text NOT NULL CHECK (source_digest ~ '^[a-f0-9]{64}$'),
  document_hash text NOT NULL,
  document_bytes text NOT NULL,
  plan_bytes text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (report_id, revision),
  FOREIGN KEY (report_id, revision, calibration_digest)
    REFERENCES rva_v4_test.requests (report_id, revision, calibration_digest),
  FOREIGN KEY (generated_by, report_id, revision)
    REFERENCES rva_v4_test.grants (id, report_id, revision),
  CHECK (document_hash = encode(sha256(convert_to(document_bytes,'UTF8')), 'hex')),
  CHECK ((document_bytes::jsonb->>'planDigest') IS NOT DISTINCT FROM
    encode(sha256(convert_to(plan_bytes,'UTF8')), 'hex')),
  CHECK ((document_bytes::jsonb#>>'{calibrationRef,digest}') IS NOT DISTINCT FROM calibration_digest),
  CHECK ((document_bytes::jsonb->>'sourceDigest') IS NOT DISTINCT FROM source_digest),
  CHECK ((document_bytes::jsonb#>>'{generation,provider}') IS NOT DISTINCT FROM 'openai'),
  CHECK ((document_bytes::jsonb->'review') IS NOT DISTINCT FROM
    '{"state":"unreviewed","clientVisible":false,"delivery":"held","email":"held","export":"held"}'::jsonb)
);

ALTER TABLE rva_v4_test.founders ENABLE ROW LEVEL SECURITY;
ALTER TABLE rva_v4_test.requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE rva_v4_test.grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE rva_v4_test.drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA rva_v4_test FROM PUBLIC;
COMMIT;
