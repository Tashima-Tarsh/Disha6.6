-- Project Design: authenticated research-planning projects with immutable revisions.
-- Briefs are planning hypotheses, not observed intelligence evidence.
create table if not exists project_design_projects (
  id uuid primary key,
  owner_user_id text not null,
  title text not null,
  status text not null default 'draft' check (status in ('draft', 'approved')),
  current_revision integer not null check (current_revision > 0),
  approved_revision integer,
  approved_by text,
  approved_at timestamptz,
  revisions jsonb not null check (jsonb_typeof(revisions) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_design_approval_consistency check (
    (status = 'draft' and approved_revision is null and approved_by is null and approved_at is null)
    or (status = 'approved' and approved_revision = current_revision and approved_by is not null and approved_at is not null)
  )
);

create index if not exists project_design_projects_owner_updated_idx
  on project_design_projects (owner_user_id, updated_at desc);
create index if not exists project_design_projects_status_idx
  on project_design_projects (status, updated_at desc);
