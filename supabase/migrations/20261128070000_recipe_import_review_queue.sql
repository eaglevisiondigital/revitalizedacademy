-- RVA staff-side recipe ingestion review queue (staging-safe, no client publication).
create table if not exists public.recipe_import_drafts (
  id uuid primary key default gen_random_uuid(),
  source_filename text not null,
  source_mime_type text not null,
  source_size_bytes bigint not null check (source_size_bytes > 0 and source_size_bytes <= 26214400),
  source_sha256 text not null,
  source_storage_path text not null unique,
  source_kind text not null check (source_kind in ('cronometer_csv','typed_text','document','pdf','image')),
  methodology_id uuid references public.nutrition_methodologies(id) on delete restrict,
  status text not null default 'uploaded'
    check (status in ('uploaded','parsed','awaiting_extraction','needs_review','approved','rejected','failed')),
  draft_json jsonb not null default '{}'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  extraction_provider text,
  extraction_model text,
  extraction_status text not null default 'not_started'
    check (extraction_status in ('not_started','completed','not_configured','failed','not_applicable')),
  error_code text,
  review_notes text,
  created_by uuid not null references auth.users(id) on delete restrict,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  approved_recipe_id uuid references public.recipes(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recipe_import_drafts_status_created_idx
  on public.recipe_import_drafts(status, created_at desc);
create index if not exists recipe_import_drafts_created_by_idx
  on public.recipe_import_drafts(created_by, created_at desc);
create index if not exists recipe_import_drafts_sha_idx
  on public.recipe_import_drafts(source_sha256);

alter table public.recipe_import_drafts enable row level security;
revoke all on public.recipe_import_drafts from anon, authenticated;
grant select, insert, update on public.recipe_import_drafts to authenticated;

drop policy if exists recipe_import_drafts_staff_select on public.recipe_import_drafts;
create policy recipe_import_drafts_staff_select on public.recipe_import_drafts
  for select to authenticated
  using ((select private.staff_has_permission((select auth.uid()), 'learning.manage')));
drop policy if exists recipe_import_drafts_staff_insert on public.recipe_import_drafts;
create policy recipe_import_drafts_staff_insert on public.recipe_import_drafts
  for insert to authenticated
  with check ((select private.staff_has_permission((select auth.uid()), 'learning.manage')));
drop policy if exists recipe_import_drafts_staff_update on public.recipe_import_drafts;
create policy recipe_import_drafts_staff_update on public.recipe_import_drafts
  for update to authenticated
  using ((select private.staff_has_permission((select auth.uid()), 'learning.manage')))
  with check ((select private.staff_has_permission((select auth.uid()), 'learning.manage')));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values (
  'recipe-imports',
  'recipe-imports',
  false,
  26214400,
  array[
    'text/csv','application/csv','text/plain','text/markdown',
    'application/pdf','image/jpeg','image/png','image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/rtf','text/rtf'
  ]
)
on conflict (id) do update set
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;
