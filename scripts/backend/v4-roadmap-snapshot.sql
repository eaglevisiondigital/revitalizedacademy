-- Dedicated TEST review store only. Run after v4-founder-store.sql.
-- The trusted operator first pins the digest of an authorized TEST export
-- on the request. The runtime has no export, import or amendment endpoint.
BEGIN;
CREATE TABLE rva_v4_test.member_snapshots (
  report_id uuid NOT NULL,
  revision integer NOT NULL,
  projection_bytes text NOT NULL,
  projection_digest text NOT NULL CHECK (
    projection_digest = encode(sha256(convert_to(projection_bytes, 'UTF8')), 'hex')),
  expires_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT false,
  PRIMARY KEY (report_id, revision),
  FOREIGN KEY (report_id, revision) REFERENCES rva_v4_test.requests,
  CHECK (jsonb_typeof(projection_bytes::jsonb) = 'object')
);
ALTER TABLE rva_v4_test.member_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE rva_v4_test.member_snapshots FROM PUBLIC;
COMMIT;
