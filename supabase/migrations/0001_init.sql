-- ============================================================
-- Iron WorkForce — initial schema (Phase 2 of the master plan)
-- Run this ONCE in the Supabase SQL Editor.
--
-- Contents:
--   1. Extensions and enums
--   2. 18 tables with constraints and indexes
--   3. Updated-at triggers + auth/org hooks
--   4. Security-definer helper functions (RLS-safe)
--   5. RPC functions: invites, scheduling, publish, approvals
--   6. Row-Level Security policies on every table
--
-- Conventions:
--   day_of_week: 1 = Monday ... 7 = Sunday
--   roles: employee < manager < admin (company owner)
-- ============================================================

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. ENUMS
-- ------------------------------------------------------------
create type public.member_role as enum ('employee', 'manager', 'admin');
create type public.member_status as enum ('active', 'suspended');
create type public.invite_role as enum ('employee', 'manager');
create type public.schedule_status as enum ('draft', 'published');
create type public.change_request_status as enum ('pending', 'approved', 'rejected', 'cancelled');
create type public.assignment_source as enum ('manager', 'ai', 'system');
create type public.suggestion_status as enum ('pending', 'accepted', 'rejected', 'expired');
create type public.run_type as enum ('ai_generation', 'validation', 'publish');
create type public.run_status as enum ('queued', 'running', 'completed', 'failed');

-- ------------------------------------------------------------
-- 2. TABLES
-- ------------------------------------------------------------

-- 2.1 Companies (tenant root)
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2.2 Public profile of every auth user
create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2.3 Membership: links users to companies with a role
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'employee',
  status public.member_status not null default 'active',
  joined_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

-- 2.4 Departments
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);

-- 2.5 Manager sub-permissions (Company Admin / Scheduling Manager / Department Manager)
create table public.manager_permissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null references public.organization_members(id) on delete cascade,
  can_manage_scheduling boolean not null default false,
  can_approve_requests boolean not null default false,
  can_manage_employees boolean not null default false,
  can_view_audit_logs boolean not null default false,
  authorized_department_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id)
);

-- 2.6 Employees (worker profile inside a company, one primary department)
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  department_id uuid not null references public.departments(id),
  employee_code text,
  job_title text,
  joined_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

-- Link employee rows to profiles for PostgREST embedded selects
alter table public.employees
  add constraint employees_user_profile_fk
  foreign key (user_id) references public.user_profiles(id) on delete cascade;

-- 2.7 Invitations (invite codes, role-bound, expiring, revocable, usage-limited)
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  code text not null unique,
  role public.invite_role not null default 'employee',
  department_id uuid references public.departments(id),
  invited_by uuid references auth.users(id),
  max_uses integer not null default 1 check (max_uses >= 1),
  uses integer not null default 0,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint invite_employee_needs_department
    check (role <> 'employee' or department_id is not null)
);

-- 2.8 Employee availability preferences (per weekday)
create table public.employee_availability (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  is_available boolean not null default true,
  note text,
  unique (employee_id, day_of_week)
);

-- 2.9 Company scheduling policy rules (flexible JSON config)
create table public.scheduling_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  rule_type text not null,
  config jsonb not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2.10 Minimum staffing per department per weekday
create table public.staffing_requirements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  min_staff integer not null check (min_staff > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (department_id, day_of_week)
);

-- 2.11 Weekly schedule container (draft AND published coexist)
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  department_id uuid not null references public.departments(id),
  week_start_date date not null,
  status public.schedule_status not null default 'draft',
  published_at timestamptz,
  published_by uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, department_id, week_start_date, status)
);

-- 2.12 The schedule content: one fixed weekly holiday per employee per week
create table public.holiday_assignments (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  source public.assignment_source not null default 'manager',
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (schedule_id, employee_id)
);

-- 2.13 Employee holiday change requests
create table public.holiday_change_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  week_start_date date not null,
  current_day smallint not null check (current_day between 1 and 7),
  requested_day smallint not null check (requested_day between 1 and 7),
  reason text not null default '',
  status public.change_request_status not null default 'pending',
  ai_check jsonb,
  staffing_check jsonb,
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2.14 Publish approval records
create table public.schedule_approvals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  requested_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

-- 2.15 Engine runs (AI generation / validation / publish) — Phase 6+ uses this
create table public.schedule_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  department_id uuid references public.departments(id),
  schedule_id uuid references public.schedules(id) on delete set null,
  run_type public.run_type not null,
  status public.run_status not null default 'queued',
  input jsonb not null default '{}',
  output jsonb not null default '{}',
  error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- 2.16 AI suggestions (advice only — AI never writes approved schedules)
create table public.ai_suggestions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id),
  department_id uuid references public.departments(id),
  schedule_id uuid references public.schedules(id) on delete set null,
  suggestion_type text not null,
  request_text text not null,
  response jsonb not null default '{}',
  status public.suggestion_status not null default 'pending',
  created_at timestamptz not null default now()
);

-- 2.17 In-app notifications
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete cascade,
  title text not null,
  body text not null default '',
  type text not null default 'general',
  data jsonb not null default '{}',
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

-- 2.18 Audit trail (only admins / audit-permitted managers read it)
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text,
  entity_id uuid,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 2b. INDEXES
-- ------------------------------------------------------------
create index idx_members_user on public.organization_members(user_id);
create index idx_departments_org on public.departments(organization_id);
create index idx_employees_user on public.employees(user_id);
create index idx_employees_dept on public.employees(department_id);
create index idx_schedules_week on public.schedules(organization_id, week_start_date);
create index idx_assignments_schedule on public.holiday_assignments(schedule_id);
create index idx_assignments_employee on public.holiday_assignments(employee_id);
create index idx_requests_org_status on public.holiday_change_requests(organization_id, status);
create index idx_notifications_user on public.notifications(user_id, is_read);
create index idx_invitations_org on public.invitations(organization_id);

-- ------------------------------------------------------------
-- 3. TRIGGERS
-- ------------------------------------------------------------

-- Generic updated_at maintenance
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'organizations','user_profiles','departments','manager_permissions','employees',
    'scheduling_rules','staffing_requirements','schedules','holiday_assignments',
    'holiday_change_requests'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at();', t
    );
  end loop;
end $$;

-- Auto-create a user profile on sign-up
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Company creator automatically becomes its admin
create or replace function public.handle_new_organization()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.organization_members (organization_id, user_id, role)
  values (new.id, new.owner_id, 'admin')
  on conflict do nothing;
  return new;
end $$;

create trigger on_organization_created
  after insert on public.organizations
  for each row execute function public.handle_new_organization();

-- ------------------------------------------------------------
-- 4. SECURITY-DEFINER HELPERS (RLS-safe: bypass RLS, no recursion)
-- ------------------------------------------------------------

create or replace function public.is_org_member(_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members
    where organization_id = _org and user_id = auth.uid() and status = 'active'
  );
$$;

create or replace function public.get_org_role(_org uuid)
returns public.member_role language sql stable security definer set search_path = public as $$
  select role from public.organization_members
  where organization_id = _org and user_id = auth.uid() and status = 'active'
  limit 1;
$$;

create or replace function public.is_admin(_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.get_org_role(_org) = 'admin';
$$;

-- _perm in ('scheduling','approve','employees','audit')
create or replace function public.has_perm(_org uuid, _perm text)
returns boolean language plpgsql stable security definer set search_path = public as $$
begin
  if public.get_org_role(_org) = 'admin' then
    return true;
  end if;
  if public.get_org_role(_org) = 'manager' then
    return coalesce((
      select case _perm
        when 'scheduling' then mp.can_manage_scheduling
        when 'approve'    then mp.can_approve_requests
        when 'employees'  then mp.can_manage_employees
        when 'audit'      then mp.can_view_audit_logs
        else false end
      from public.manager_permissions mp
      join public.organization_members m on m.id = mp.member_id
      where m.organization_id = _org and m.user_id = auth.uid()
    ), false);
  end if;
  return false;
end $$;

-- Department-scoped access: admins and scheduling/employees managers see all;
-- department managers only their authorized departments.
create or replace function public.can_access_department(_org uuid, _dept uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin(_org)
      or public.has_perm(_org, 'scheduling')
      or public.has_perm(_org, 'employees')
      or (
        public.get_org_role(_org) = 'manager'
        and exists (
          select 1 from public.manager_permissions mp
          join public.organization_members m on m.id = mp.member_id
          where m.organization_id = _org and m.user_id = auth.uid()
            and _dept = any (mp.authorized_department_ids)
        )
      );
$$;

-- Do two users share at least one active organization?
create or replace function public.shares_org(_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organization_members a
    join public.organization_members b on a.organization_id = b.organization_id
    where a.user_id = auth.uid() and b.user_id = _user
      and a.status = 'active' and b.status = 'active'
  );
$$;

-- Can the caller edit content of a given schedule (draft or published)?
create or replace function public.can_edit_schedule(_schedule uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare s public.schedules%rowtype;
begin
  select * into s from public.schedules where id = _schedule;
  if not found then return false; end if;
  return public.is_org_member(s.organization_id)
     and (public.is_admin(s.organization_id) or public.has_perm(s.organization_id, 'scheduling'));
end $$;

-- ------------------------------------------------------------
-- 5. RPC FUNCTIONS (the app calls these via supabase.rpc)
-- ------------------------------------------------------------

-- Validate an invite code before registration (safe to call pre-auth).
-- Returns jsonb with valid/organization_name/role, or null when invalid.
create or replace function public.validate_invite_code(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'valid', true,
    'organization_name', o.name,
    'role', i.role
  )
  from public.invitations i
  join public.organizations o on o.id = i.organization_id
  where i.code = upper(btrim(p_code))
    and i.revoked_at is null
    and (i.expires_at is null or i.expires_at > now())
    and i.uses < i.max_uses
  limit 1;
$$;

-- Accept an invite: creates membership (+ employee row for employees).
-- Enforces: valid code, single active organization, role comes from the invite.
create or replace function public.accept_invite(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_inv public.invitations%rowtype;
  v_org uuid;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'You must be signed in to use an invite code';
  end if;
  if exists (
    select 1 from public.organization_members where user_id = v_uid and status = 'active'
  ) then
    raise exception 'You already belong to an organization';
  end if;

  select * into v_inv from public.invitations where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'Invalid invite code'; end if;
  if v_inv.revoked_at is not null then raise exception 'This invite code has been revoked'; end if;
  if v_inv.expires_at is not null and v_inv.expires_at < now() then
    raise exception 'This invite code has expired';
  end if;
  if v_inv.uses >= v_inv.max_uses then raise exception 'This invite code has reached its usage limit'; end if;

  insert into public.organization_members (organization_id, user_id, role)
    values (v_inv.organization_id, v_uid, v_inv.role::text::public.member_role)
    returning organization_id into v_org;

  if v_inv.role = 'employee' then
    insert into public.employees (organization_id, user_id, department_id)
    values (v_inv.organization_id, v_uid, v_inv.department_id);
  end if;

  update public.invitations set uses = uses + 1 where id = v_inv.id;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, details)
  values (v_org, v_uid, 'invite.accepted', 'invitation', v_inv.id,
          jsonb_build_object('role', v_inv.role));

  return v_org;
end $$;

-- Create an invite code (admin or employees-permitted manager).
create or replace function public.create_invitation(
  p_role text,
  p_department uuid default null,
  p_expires_days int default 7,
  p_max_uses int default 1
)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_code text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select organization_id into v_org from public.organization_members
    where user_id = auth.uid() and status = 'active' limit 1;
  if v_org is null then raise exception 'You do not belong to an organization'; end if;
  if not (public.is_admin(v_org) or public.has_perm(v_org, 'employees')) then
    raise exception 'You are not allowed to create invitations';
  end if;
  if p_role not in ('employee', 'manager') then raise exception 'Invalid invite role'; end if;
  if p_role = 'employee' and p_department is null then
    raise exception 'Employee invites must include a department';
  end if;
  if p_department is not null and not exists (
    select 1 from public.departments d where d.id = p_department and d.organization_id = v_org
  ) then
    raise exception 'Department not found in your organization';
  end if;

  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.invitations where code = v_code);
  end loop;

  insert into public.invitations
    (organization_id, code, role, department_id, invited_by, max_uses, expires_at)
  values
    (v_org, v_code, p_role::public.invite_role, p_department, auth.uid(),
     greatest(p_max_uses, 1), now() + make_interval(days => greatest(p_expires_days, 1)));

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, details)
  values (v_org, auth.uid(), 'invitation.created', 'invitation',
          jsonb_build_object('role', p_role, 'code', v_code));

  return v_code;
end $$;

-- Get or create the draft schedule for a department + week.
create or replace function public.ensure_draft_schedule(p_department uuid, p_week date)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select organization_id into v_org from public.departments where id = p_department;
  if v_org is null or not public.can_access_department(v_org, p_department) then
    raise exception 'You do not have access to this department';
  end if;

  select id into v_id from public.schedules
    where department_id = p_department and week_start_date = p_week and status = 'draft'
    limit 1;
  if v_id is null then
    insert into public.schedules (organization_id, department_id, week_start_date, status, created_by)
      values (v_org, p_department, p_week, 'draft', auth.uid())
      returning id into v_id;
  end if;
  return v_id;
end $$;

-- Deterministic validation of a weekly schedule (hard rules):
--   * every active department employee has exactly one holiday
--   * staffing requirements must be met on every configured day
create or replace function public.validate_week_schedule(p_schedule uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_sched public.schedules%rowtype;
  v_total int;
  v_off int;
  v_errors jsonb := '[]'::jsonb;
  v_warnings jsonb := '[]'::jsonb;
  r record;
begin
  select * into v_sched from public.schedules where id = p_schedule;
  if not found then raise exception 'Schedule not found'; end if;

  -- missing assignments
  for r in
    select e.id as emp_id, coalesce(nullif(up.full_name, ''), e.employee_code, 'Unknown') as emp_name
    from public.employees e
    left join public.user_profiles up on up.id = e.user_id
    where e.organization_id = v_sched.organization_id
      and e.department_id = v_sched.department_id
      and e.is_active
      and not exists (
        select 1 from public.holiday_assignments ha
        where ha.schedule_id = p_schedule and ha.employee_id = e.id
      )
  loop
    v_errors := v_errors || jsonb_build_object(
      'type', 'missing_assignment', 'employee_id', r.emp_id, 'message',
      r.emp_name || ' has no fixed weekly holiday assigned.'
    );
  end loop;

  -- staffing coverage
  for r in
    select sr.day_of_week, sr.min_staff
    from public.staffing_requirements sr
    where sr.department_id = v_sched.department_id
  loop
    select count(*) into v_total
      from public.employees e
      where e.department_id = v_sched.department_id and e.is_active;
    select count(*) into v_off
      from public.holiday_assignments ha
      join public.employees e on e.id = ha.employee_id
      where ha.schedule_id = p_schedule
        and ha.day_of_week = r.day_of_week
        and e.is_active;
    if (v_total - v_off) < r.min_staff then
      v_errors := v_errors || jsonb_build_object(
        'type', 'staffing_shortage', 'day_of_week', r.day_of_week,
        'required', r.min_staff, 'available', v_total - v_off,
        'message', 'Day ' || r.day_of_week || ': ' || (v_total - v_off) ||
                   ' available but ' || r.min_staff || ' required.'
      );
    elsif (v_total - v_off) = r.min_staff then
      v_warnings := v_warnings || jsonb_build_object(
        'type', 'staffing_at_minimum', 'day_of_week', r.day_of_week,
        'available', v_total - v_off,
        'message', 'Day ' || r.day_of_week || ': staffing is exactly at the minimum (' ||
                   (v_total - v_off) || ').'
      );
    end if;
  end loop;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'errors', v_errors,
    'warnings', v_warnings
  );
end $$;

-- Publish: re-validate server-side, then publish + notify employees.
-- The client can NOT publish without passing this check (hard rule).
create or replace function public.publish_schedule(p_schedule uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sched public.schedules%rowtype;
  v_check jsonb;
  v_emp record;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_sched from public.schedules where id = p_schedule;
  if not found then raise exception 'Schedule not found'; end if;
  if not public.can_edit_schedule(p_schedule) then
    raise exception 'You are not allowed to publish schedules';
  end if;

  v_check := public.validate_week_schedule(p_schedule);
  if (v_check->>'ok')::boolean is not true then
    raise exception 'VALIDATION_FAILED: %', v_check::text;
  end if;

  update public.schedules
    set status = 'published', published_at = now(), published_by = auth.uid()
    where id = p_schedule;

  insert into public.schedule_approvals
    (organization_id, schedule_id, requested_by, approved_by, status, decided_at)
  values
    (v_sched.organization_id, p_schedule, auth.uid(), auth.uid(), 'approved', now());

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id)
  values (v_sched.organization_id, auth.uid(), 'schedule.published', 'schedule', p_schedule);

  for v_emp in
    select e.user_id
    from public.employees e
    where e.department_id = v_sched.department_id
      and e.is_active
      and e.user_id is not null
  loop
    insert into public.notifications (user_id, organization_id, title, body, type, data)
    values (
      v_emp.user_id, v_sched.organization_id,
      'New schedule published',
      'Your work schedule for the week of ' || v_sched.week_start_date::text || ' is now available.',
      'schedule_published',
      jsonb_build_object('schedule_id', p_schedule, 'week_start_date', v_sched.week_start_date)
    );
  end loop;

  return jsonb_build_object('published', true, 'schedule_id', p_schedule);
end $$;

-- Approve / reject a holiday change request.
-- Approving moves the holiday, re-validates staffing, notifies the employee.
create or replace function public.approve_change_request(
  p_request uuid,
  p_decision text,
  p_note text default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_req public.holiday_change_requests%rowtype;
  v_emp public.employees%rowtype;
  v_sched uuid;
  v_check jsonb;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select * into v_req from public.holiday_change_requests where id = p_request;
  if not found then raise exception 'Request not found'; end if;
  if v_req.status <> 'pending' then raise exception 'This request was already reviewed'; end if;
  if not (public.is_admin(v_req.organization_id) or public.has_perm(v_req.organization_id, 'approve')) then
    raise exception 'You are not allowed to review change requests';
  end if;

  select * into v_emp from public.employees where id = v_req.employee_id;

  if p_decision = 'approve' then
    select id into v_sched
      from public.schedules
      where organization_id = v_req.organization_id
        and department_id = v_emp.department_id
        and week_start_date = v_req.week_start_date
      order by case status when 'published' then 0 else 1 end,
               published_at desc nulls last
      limit 1;
    if v_sched is null then
      raise exception 'No schedule exists for that week yet';
    end if;

    update public.holiday_assignments
      set day_of_week = v_req.requested_day
      where schedule_id = v_sched and employee_id = v_req.employee_id;
    if not found then
      insert into public.holiday_assignments
        (schedule_id, organization_id, employee_id, day_of_week, source)
      values (v_sched, v_req.organization_id, v_req.employee_id, v_req.requested_day, 'manager');
    end if;

    v_check := public.validate_week_schedule(v_sched);
    if (v_check->>'ok')::boolean is not true then
      raise exception 'APPROVAL_WOULD_VIOLATE_STAFFING: %', v_check::text;
    end if;

    update public.holiday_change_requests
      set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(),
          review_note = p_note, staffing_check = v_check
      where id = p_request;

    insert into public.notifications (user_id, organization_id, title, body, type, data)
    values (
      v_emp.user_id, v_req.organization_id,
      'Change request approved',
      'Your holiday change request for the week of ' || v_req.week_start_date::text || ' was approved.',
      'change_request', jsonb_build_object('request_id', p_request, 'status', 'approved')
    );
    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id)
    values (v_req.organization_id, auth.uid(), 'change_request.approved', 'holiday_change_request', p_request);

    return jsonb_build_object('status', 'approved', 'schedule_id', v_sched);

  elsif p_decision = 'reject' then
    update public.holiday_change_requests
      set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
      where id = p_request;

    insert into public.notifications (user_id, organization_id, title, body, type, data)
    values (
      v_emp.user_id, v_req.organization_id,
      'Change request rejected',
      'Your holiday change request for the week of ' || v_req.week_start_date::text || ' was rejected.' ||
      coalesce(' Note: ' || p_note, ''),
      'change_request', jsonb_build_object('request_id', p_request, 'status', 'rejected')
    );
    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id)
    values (v_req.organization_id, auth.uid(), 'change_request.rejected', 'holiday_change_request', p_request);

    return jsonb_build_object('status', 'rejected');

  else
    raise exception 'Decision must be approve or reject';
  end if;
end $$;

-- ------------------------------------------------------------
-- 6. ROW-LEVEL SECURITY (company isolation is enforced here)
-- ------------------------------------------------------------

alter table public.organizations enable row level security;
create policy "org_select" on public.organizations for select to authenticated
  using (public.is_org_member(id));
create policy "org_insert" on public.organizations for insert to authenticated
  with check (auth.uid() = owner_id);
create policy "org_update" on public.organizations for update to authenticated
  using (public.is_admin(id)) with check (public.is_admin(id));

alter table public.user_profiles enable row level security;
create policy "profile_select" on public.user_profiles for select to authenticated
  using (id = auth.uid() or public.shares_org(id));
create policy "profile_update" on public.user_profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

alter table public.organization_members enable row level security;
create policy "member_select" on public.organization_members for select to authenticated
  using (public.is_org_member(organization_id));
create policy "member_update" on public.organization_members for update to authenticated
  using (public.is_admin(organization_id)) with check (public.is_admin(organization_id));
create policy "member_delete" on public.organization_members for delete to authenticated
  using (public.is_admin(organization_id) and user_id <> auth.uid());

alter table public.departments enable row level security;
create policy "dept_select" on public.departments for select to authenticated
  using (public.is_org_member(organization_id));
create policy "dept_insert" on public.departments for insert to authenticated
  with check (public.is_admin(organization_id) or public.has_perm(organization_id, 'employees'));
create policy "dept_update" on public.departments for update to authenticated
  using (public.is_admin(organization_id) or public.has_perm(organization_id, 'employees'))
  with check (public.is_admin(organization_id) or public.has_perm(organization_id, 'employees'));
create policy "dept_delete" on public.departments for delete to authenticated
  using (public.is_admin(organization_id));

alter table public.manager_permissions enable row level security;
create policy "mperm_select" on public.manager_permissions for select to authenticated
  using (
    public.is_admin(organization_id)
    or exists (
      select 1 from public.organization_members m
      where m.id = member_id and m.user_id = auth.uid()
    )
  );
create policy "mperm_insert" on public.manager_permissions for insert to authenticated
  with check (public.is_admin(organization_id));
create policy "mperm_update" on public.manager_permissions for update to authenticated
  using (public.is_admin(organization_id)) with check (public.is_admin(organization_id));
create policy "mperm_delete" on public.manager_permissions for delete to authenticated
  using (public.is_admin(organization_id));

alter table public.employees enable row level security;
create policy "emp_select" on public.employees for select to authenticated
  using (public.is_org_member(organization_id));
create policy "emp_insert" on public.employees for insert to authenticated
  with check (
    public.is_admin(organization_id)
    or public.has_perm(organization_id, 'employees')
    or public.can_access_department(organization_id, department_id)
  );
create policy "emp_update" on public.employees for update to authenticated
  using (
    public.is_admin(organization_id) or public.has_perm(organization_id, 'employees')
  )
  with check (
    public.is_admin(organization_id) or public.has_perm(organization_id, 'employees')
  );
create policy "emp_delete" on public.employees for delete to authenticated
  using (public.is_admin(organization_id));

alter table public.invitations enable row level security;
create policy "inv_select" on public.invitations for select to authenticated
  using (public.is_admin(organization_id) or public.has_perm(organization_id, 'employees'));
create policy "inv_insert" on public.invitations for insert to authenticated
  with check (public.is_admin(organization_id) or public.has_perm(organization_id, 'employees'));
create policy "inv_update" on public.invitations for update to authenticated
  using (public.is_admin(organization_id) or public.has_perm(organization_id, 'employees'))
  with check (public.is_admin(organization_id) or public.has_perm(organization_id, 'employees'));
create policy "inv_delete" on public.invitations for delete to authenticated
  using (public.is_admin(organization_id));

alter table public.employee_availability enable row level security;
create policy "avail_select" on public.employee_availability for select to authenticated
  using (
    exists (
      select 1 from public.employees e
      where e.id = employee_id and public.is_org_member(e.organization_id)
    )
  );
create policy "avail_write" on public.employee_availability for insert to authenticated
  with check (
    exists (
      select 1 from public.employees e
      where e.id = employee_id
        and (e.user_id = auth.uid() or public.has_perm(e.organization_id, 'employees'))
    )
  );
create policy "avail_update" on public.employee_availability for update to authenticated
  using (
    exists (
      select 1 from public.employees e
      where e.id = employee_id
        and (e.user_id = auth.uid() or public.has_perm(e.organization_id, 'employees'))
    )
  );
create policy "avail_delete" on public.employee_availability for delete to authenticated
  using (
    exists (
      select 1 from public.employees e
      where e.id = employee_id
        and (e.user_id = auth.uid() or public.has_perm(e.organization_id, 'employees'))
    )
  );

alter table public.scheduling_rules enable row level security;
create policy "rule_select" on public.scheduling_rules for select to authenticated
  using (public.is_org_member(organization_id));
create policy "rule_write" on public.scheduling_rules for insert to authenticated
  with check (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'));
create policy "rule_update" on public.scheduling_rules for update to authenticated
  using (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
  with check (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'));
create policy "rule_delete" on public.scheduling_rules for delete to authenticated
  using (public.is_admin(organization_id));

alter table public.staffing_requirements enable row level security;
create policy "staff_select" on public.staffing_requirements for select to authenticated
  using (public.is_org_member(organization_id));
create policy "staff_insert" on public.staffing_requirements for insert to authenticated
  with check (
    (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    and public.can_access_department(organization_id, department_id)
  );
create policy "staff_update" on public.staffing_requirements for update to authenticated
  using (
    (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    and public.can_access_department(organization_id, department_id)
  )
  with check (
    (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    and public.can_access_department(organization_id, department_id)
  );
create policy "staff_delete" on public.staffing_requirements for delete to authenticated
  using (
    (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    and public.can_access_department(organization_id, department_id)
  );

alter table public.schedules enable row level security;
create policy "sched_select" on public.schedules for select to authenticated
  using (
    public.is_org_member(organization_id)
    and (
      status = 'published'
      or public.has_perm(organization_id, 'scheduling')
    )
  );
create policy "sched_insert" on public.schedules for insert to authenticated
  with check (
    (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    and public.can_access_department(organization_id, department_id)
  );
create policy "sched_update" on public.schedules for update to authenticated
  using (
    (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    and public.can_access_department(organization_id, department_id)
  )
  with check (
    (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    and public.can_access_department(organization_id, department_id)
  );

alter table public.holiday_assignments enable row level security;
create policy "assign_select" on public.holiday_assignments for select to authenticated
  using (
    public.is_org_member(organization_id)
    and (
      exists (
        select 1 from public.schedules s
        where s.id = schedule_id and s.status = 'published'
      )
      or public.can_edit_schedule(schedule_id)
    )
  );
create policy "assign_insert" on public.holiday_assignments for insert to authenticated
  with check (public.can_edit_schedule(schedule_id) and public.is_org_member(organization_id));
create policy "assign_update" on public.holiday_assignments for update to authenticated
  using (public.can_edit_schedule(schedule_id) and public.is_org_member(organization_id))
  with check (public.can_edit_schedule(schedule_id) and public.is_org_member(organization_id));
create policy "assign_delete" on public.holiday_assignments for delete to authenticated
  using (public.can_edit_schedule(schedule_id) and public.is_org_member(organization_id));

alter table public.holiday_change_requests enable row level security;
create policy "cr_select" on public.holiday_change_requests for select to authenticated
  using (
    exists (
      select 1 from public.employees e
      where e.id = employee_id and e.user_id = auth.uid()
    )
    or (
      public.is_org_member(organization_id)
      and (public.is_admin(organization_id) or public.has_perm(organization_id, 'approve'))
    )
  );
create policy "cr_insert" on public.holiday_change_requests for insert to authenticated
  with check (
    exists (
      select 1 from public.employees e
      where e.id = employee_id
        and e.user_id = auth.uid()
        and e.organization_id = organization_id
        and e.is_active
    )
  );
create policy "cr_review_update" on public.holiday_change_requests for update to authenticated
  using (
    public.is_admin(organization_id) or public.has_perm(organization_id, 'approve')
  )
  with check (
    public.is_admin(organization_id) or public.has_perm(organization_id, 'approve')
  );
create policy "cr_cancel_update" on public.holiday_change_requests for update to authenticated
  using (
    exists (
      select 1 from public.employees e
      where e.id = employee_id and e.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.employees e
      where e.id = employee_id and e.user_id = auth.uid()
    )
    and status = 'cancelled'
  );

alter table public.schedule_approvals enable row level security;
create policy "sa_select" on public.schedule_approvals for select to authenticated
  using (
    public.is_org_member(organization_id)
    and (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
  );
create policy "sa_insert" on public.schedule_approvals for insert to authenticated
  with check (
    public.is_org_member(organization_id)
    and (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
  );
create policy "sa_update" on public.schedule_approvals for update to authenticated
  using (
    public.is_org_member(organization_id)
    and (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
  );

alter table public.schedule_runs enable row level security;
create policy "run_select" on public.schedule_runs for select to authenticated
  using (
    public.is_org_member(organization_id)
    and (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
  );

alter table public.ai_suggestions enable row level security;
create policy "ai_select" on public.ai_suggestions for select to authenticated
  using (
    created_by = auth.uid()
    or (
      public.is_org_member(organization_id)
      and (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
    )
  );
create policy "ai_insert" on public.ai_suggestions for insert to authenticated
  with check (
    public.is_org_member(organization_id)
    and (public.is_admin(organization_id) or public.has_perm(organization_id, 'scheduling'))
  );
create policy "ai_update" on public.ai_suggestions for update to authenticated
  using (
    created_by = auth.uid()
    or public.is_admin(organization_id)
    or public.has_perm(organization_id, 'scheduling')
  );

alter table public.notifications enable row level security;
create policy "notif_select" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "notif_update" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

alter table public.audit_logs enable row level security;
create policy "audit_select" on public.audit_logs for select to authenticated
  using (
    organization_id is not null
    and (
      public.is_admin(organization_id) or public.has_perm(organization_id, 'audit')
    )
  );

-- Done. Insertions into members/notifications/audit/runs happen through the
-- security-definer functions above or the service_role key — never directly
-- from the mobile client.
