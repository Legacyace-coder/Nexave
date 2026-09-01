create table if not exists public.investment_suitability_assessments (
  id uuid primary key default gen_random_uuid(),

  user_id uuid not null references auth.users(id) on delete cascade,

  assessment_version integer not null default 1,

  risk_profile text not null,
  risk_capacity integer,
  risk_tolerance integer,
  horizon_score integer,
  knowledge_score integer,
  assessment_score integer,
  confidence integer,

  status text not null default 'active',

  blockers jsonb not null default '[]'::jsonb,
  reasons jsonb not null default '[]'::jsonb,

  answers jsonb not null default '{}'::jsonb,

  completed_at timestamptz not null default now(),
  is_current boolean not null default true,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists investment_suitability_user_idx
  on public.investment_suitability_assessments(user_id);

create index if not exists investment_suitability_current_idx
  on public.investment_suitability_assessments(user_id, is_current);

alter table public.investment_suitability_assessments
  enable row level security;

create policy "Users can view their own suitability assessments"
  on public.investment_suitability_assessments
  for select
  using (auth.uid() = user_id);

create policy "Users can create their own suitability assessments"
  on public.investment_suitability_assessments
  for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own suitability assessments"
  on public.investment_suitability_assessments
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
