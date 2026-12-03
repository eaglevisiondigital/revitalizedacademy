-- Restore the policy table from the deployed affiliate schema before onboarding
-- declares its composite return type. Existing installations already have it.
create table if not exists private.affiliate_access_policies (
  policy_key text not null,
  revision integer not null check (revision > 0),
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  nda_template_id uuid not null references public.agreement_templates(id),
  nda_template_version text not null,
  nda_template_hash text not null check (nda_template_hash ~ '^[a-f0-9]{64}$'),
  training_mode text not null default 'unresolved'
    check (training_mode in ('unresolved', 'required', 'not_required')),
  training_reference text,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  approval_reference text,
  starts_at timestamptz not null default now(),
  expires_at timestamptz,
  primary key (policy_key, revision),
  check (expires_at is null or expires_at > starts_at),
  check (
    status <> 'approved' or (
      approved_by is not null and approved_at is not null
      and nullif(btrim(approval_reference), '') is not null
      and training_mode <> 'unresolved'
      and nullif(btrim(training_reference), '') is not null
    )
  )
);

alter table private.affiliate_access_policies enable row level security;
revoke all on table private.affiliate_access_policies from public, anon, authenticated, service_role;
