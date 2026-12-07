-- CardioSim: Heart Hero Simulation
-- Initial Supabase PostgreSQL schema, RLS policies, SPSS export view, and keep-alive ping
-- Run this script in Supabase SQL Editor (safe to re-run / idempotent).

-- ============================================================================
-- 1. Private helper schema (never exposed through PostgREST)
-- ============================================================================
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ============================================================================
-- 2. Shared trigger functions
-- ============================================================================
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- 3. Core tables (1 row per user in profiles & user_learning_state;
--    1 latest row per (user_id, case_id) in case_progress for clean SPSS export)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  student_id text check (student_id is null or char_length(student_id) <= 80),
  full_name text check (full_name is null or char_length(full_name) <= 160),
  institution text not null default 'คณะพยาบาลศาสตร์ มหาวิทยาลัยขอนแก่น'
    check (char_length(institution) <= 200),
  role text not null default 'student'
    check (role in ('student', 'admin')),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_admin_idx
  on public.profiles (id)
  where role = 'admin';

-- Prevent non-service-role users from escalating their own role via client API
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role then
    -- Allow service_role / postgres SQL editor (where auth.uid() is null)
    if (select auth.uid()) is not null then
      raise exception 'Role modification is restricted to database administrators';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

drop trigger if exists trg_profiles_prevent_role_escalation on public.profiles;
create trigger trg_profiles_prevent_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_role_escalation();

-- Auto-create a profile row on first Google OAuth sign-in
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do update
    set email = excluded.email,
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- Web learning state (shared across cases: Pre-test, Learning Hub, active stage)
create table if not exists public.user_learning_state (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  current_stage text not null default 'PRETEST',
  active_case_id text,
  pre_test_score integer not null default 0 check (pre_test_score >= 0 and pre_test_score <= 10),
  pre_test_answers jsonb not null default '{}'::jsonb,
  learning_topics_read integer[] not null default '{}'::integer[],
  total_time_seconds integer not null default 0 check (total_time_seconds >= 0),
  pre_test_completed_at timestamptz,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_learning_state_updated_at on public.user_learning_state;
create trigger trg_user_learning_state_updated_at
  before update on public.user_learning_state
  for each row execute function public.handle_updated_at();

-- Per-case mid-game checkpoint & latest research telemetry (1 row per user per case)
create table if not exists public.case_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  case_id text not null check (char_length(case_id) > 0 and char_length(case_id) <= 100),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  current_mission text,
  checkpoint_version integer,
  checkpoint_json jsonb,
  game_result_json jsonb,
  game_score_status text check (game_score_status is null or game_score_status in ('demo', 'unscored', 'scored')),
  game_demo_score numeric(5, 2),
  game_duration_ms integer check (game_duration_ms is null or game_duration_ms >= 0),
  game_attempts integer check (game_attempts is null or game_attempts >= 0),
  game_mistakes integer check (game_mistakes is null or game_mistakes >= 0),
  game_hints integer check (game_hints is null or game_hints >= 0),
  game_findings_count integer check (game_findings_count is null or game_findings_count >= 0),
  game_clinical_status text,
  post_test_score integer check (post_test_score is null or (post_test_score >= 0 and post_test_score <= 10)),
  post_test_answers jsonb not null default '{}'::jsonb,
  learning_gain numeric(4, 2),
  ncjmm_scores jsonb,
  hotspots_discovered integer not null default 0 check (hotspots_discovered >= 0),
  prioritization_errors integer not null default 0 check (prioritization_errors >= 0),
  medication_errors integer not null default 0 check (medication_errors >= 0),
  io_errors integer not null default 0 check (io_errors >= 0),
  survey_scores jsonb not null default '{}'::jsonb,
  feedback_text text not null default '',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint case_progress_user_case_unique unique (user_id, case_id)
);

create index if not exists case_progress_user_id_idx
  on public.case_progress (user_id);

create index if not exists case_progress_case_status_idx
  on public.case_progress (case_id, status);

drop trigger if exists trg_case_progress_updated_at on public.case_progress;
create trigger trg_case_progress_updated_at
  before update on public.case_progress
  for each row execute function public.handle_updated_at();

-- ============================================================================
-- 4. Private admin check helper & Row Level Security (RLS)
-- ============================================================================
create or replace function private.is_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function private.is_admin() from public;
revoke execute on function private.is_admin() from anon;
grant execute on function private.is_admin() to authenticated;

-- Enable RLS on all core tables
alter table public.profiles enable row level security;
alter table public.user_learning_state enable row level security;
alter table public.case_progress enable row level security;

-- profiles policies
drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin
  on public.profiles
  for select
  to authenticated
  using (
    id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own
  on public.profiles
  for insert
  to authenticated
  with check (
    id = (select auth.uid())
    and role = 'student'
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- user_learning_state policies
drop policy if exists user_learning_state_select_own_or_admin on public.user_learning_state;
create policy user_learning_state_select_own_or_admin
  on public.user_learning_state
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists user_learning_state_insert_own on public.user_learning_state;
create policy user_learning_state_insert_own
  on public.user_learning_state
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists user_learning_state_update_own on public.user_learning_state;
create policy user_learning_state_update_own
  on public.user_learning_state
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- case_progress policies
drop policy if exists case_progress_select_own_or_admin on public.case_progress;
create policy case_progress_select_own_or_admin
  on public.case_progress
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
  );

drop policy if exists case_progress_insert_own on public.case_progress;
create policy case_progress_insert_own
  on public.case_progress
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists case_progress_update_own on public.case_progress;
create policy case_progress_update_own
  on public.case_progress
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists case_progress_delete_own on public.case_progress;
create policy case_progress_delete_own
  on public.case_progress
  for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ============================================================================
-- 5. Researcher / SPSS Export View (respects caller RLS via security_invoker)
-- ============================================================================
create or replace view public.v_research_spss_export
with (security_invoker = true)
as
with extracted as (
  select
    p.id as user_id,
    p.email,
    coalesce(nullif(btrim(p.student_id), ''), 'ANONYMOUS') as student_id,
    coalesce(nullif(btrim(p.full_name), ''), 'ไม่ระบุ') as student_name,
    coalesce(p.institution, '') as student_institution,
    coalesce(uls.pre_test_score, 0) as pre_test_score,
    cp.post_test_score,
    cp.learning_gain as normalized_learning_gain,
    cp.case_id,
    cp.status as case_status,
    cp.current_mission,
    coalesce(cp.game_score_status, '') as game_score_status,
    cp.game_demo_score,
    case
      when cp.game_duration_ms is not null
        then round((cp.game_duration_ms::numeric / 60000.0), 2)
      else null
    end as game_duration_minutes,
    cp.game_attempts,
    cp.game_mistakes,
    cp.game_hints,
    cp.game_findings_count,
    coalesce(cp.game_clinical_status, '') as game_clinical_status,
    (cp.ncjmm_scores ->> 'recognizeCues')::numeric as ncjmm_recognize_cues,
    (cp.ncjmm_scores ->> 'analyzeCues')::numeric as ncjmm_analyze_cues,
    (cp.ncjmm_scores ->> 'prioritizeHypotheses')::numeric as ncjmm_prioritize_hypotheses,
    (cp.ncjmm_scores ->> 'generateSolutions')::numeric as ncjmm_generate_solutions,
    (cp.ncjmm_scores ->> 'takeAction')::numeric as ncjmm_take_action,
    (cp.ncjmm_scores ->> 'evaluateOutcomes')::numeric as ncjmm_evaluate_outcomes,
    round((coalesce(uls.total_time_seconds, 0)::numeric / 60.0), 1) as total_time_minutes,
    cp.hotspots_discovered,
    cp.prioritization_errors,
    cp.medication_errors,
    cp.io_errors,
    (cp.survey_scores ->> 'q1')::integer as survey_q1,
    (cp.survey_scores ->> 'q2')::integer as survey_q2,
    (cp.survey_scores ->> 'q3')::integer as survey_q3,
    (cp.survey_scores ->> 'q4')::integer as survey_q4,
    (cp.survey_scores ->> 'q5')::integer as survey_q5,
    (cp.survey_scores ->> 'q6')::integer as survey_q6,
    (cp.survey_scores ->> 'q7')::integer as survey_q7,
    (cp.survey_scores ->> 'q8')::integer as survey_q8,
    (cp.survey_scores ->> 'q9')::integer as survey_q9,
    (cp.survey_scores ->> 'q10')::integer as survey_q10,
    coalesce(cp.feedback_text, '') as feedback_text,
    cp.completed_at as completed_timestamp,
    cp.updated_at
  from public.case_progress cp
  join public.profiles p on p.id = cp.user_id
  left join public.user_learning_state uls on uls.user_id = cp.user_id
)
select
  e.user_id,
  e.email,
  e.case_status,
  e.current_mission,
  e.student_id,
  e.student_name,
  e.student_institution,
  e.pre_test_score,
  e.post_test_score,
  e.normalized_learning_gain,
  e.case_id,
  e.game_score_status,
  e.game_demo_score,
  e.game_duration_minutes,
  e.game_attempts,
  e.game_mistakes,
  e.game_hints,
  e.game_findings_count,
  e.game_clinical_status,
  e.ncjmm_recognize_cues,
  e.ncjmm_analyze_cues,
  e.ncjmm_prioritize_hypotheses,
  e.ncjmm_generate_solutions,
  e.ncjmm_take_action,
  e.ncjmm_evaluate_outcomes,
  e.total_time_minutes,
  e.hotspots_discovered,
  e.prioritization_errors,
  e.medication_errors,
  e.io_errors,
  e.survey_q1,
  e.survey_q2,
  e.survey_q3,
  e.survey_q4,
  e.survey_q5,
  e.survey_q6,
  e.survey_q7,
  e.survey_q8,
  e.survey_q9,
  e.survey_q10,
  (
    select round(avg(v)::numeric, 2)
    from unnest(array[e.survey_q1, e.survey_q2, e.survey_q3, e.survey_q4, e.survey_q5]) as v
    where v between 1 and 5
  ) as survey_domain1_mean,
  (
    select round(avg(v)::numeric, 2)
    from unnest(array[e.survey_q6, e.survey_q7, e.survey_q8]) as v
    where v between 1 and 5
  ) as survey_domain2_mean,
  (
    select round(avg(v)::numeric, 2)
    from unnest(array[e.survey_q9, e.survey_q10]) as v
    where v between 1 and 5
  ) as survey_domain3_mean,
  (
    select round(avg(v)::numeric, 2)
    from unnest(array[
      e.survey_q1, e.survey_q2, e.survey_q3, e.survey_q4, e.survey_q5,
      e.survey_q6, e.survey_q7, e.survey_q8, e.survey_q9, e.survey_q10
    ]) as v
    where v between 1 and 5
  ) as survey_overall_mean,
  e.feedback_text,
  e.completed_timestamp,
  e.updated_at
from extracted e;

grant select on public.v_research_spss_export to authenticated;

-- ============================================================================
-- 6. Single-row Keep-Alive Health Table & Throttled Ping RPC
--    Prevents Supabase Free Tier 7-day inactivity auto-pause without bloat.
-- ============================================================================
create table if not exists public.system_health (
  id integer primary key check (id = 1),
  last_ping_at timestamptz not null default now(),
  ping_count bigint not null default 0
);

alter table public.system_health enable row level security;

-- No direct table access needed for anon/authenticated; only via keepalive_ping()
create or replace function public.keepalive_ping()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.system_health%rowtype;
begin
  select * into v_row from public.system_health where id = 1;

  if not found then
    insert into public.system_health (id, last_ping_at, ping_count)
    values (1, now(), 1)
    on conflict (id) do update
      set last_ping_at = now(),
          ping_count = public.system_health.ping_count + 1
    returning * into v_row;
  elsif now() - v_row.last_ping_at >= interval '1 hour' then
    update public.system_health
    set last_ping_at = now(),
        ping_count = ping_count + 1
    where id = 1
    returning * into v_row;
  end if;

  return jsonb_build_object(
    'ok', true,
    'last_ping_at', v_row.last_ping_at,
    'ping_count', v_row.ping_count
  );
end;
$$;

revoke all on function public.keepalive_ping() from public;
grant execute on function public.keepalive_ping() to anon, authenticated;
