-- =====================================================================
-- Year-End Party Attendance — Database (Supabase / PostgreSQL 15+)
-- Run once in Supabase → SQL Editor, then do the ADMIN step at the bottom.
--   1. Extensions & schemas      4. Public RPC: guests (anyone with the QR link)
--   2. Tables & triggers         5. Public RPC: admin only
--   3. Helper functions          6. Security: grants + Row Level Security
--
-- Security model
--   * Guests are NOT signed in. They can only call check_in() and
--     list_departments(); they can never read the guest list.
--   * The admin signs in with a Supabase account whose id is in
--     private.admins. Every admin function checks that first, so a random
--     sign-up (if sign-ups are left on) gets nothing.
--   * Tables have Row Level Security on and NO policies: all access goes
--     through the functions below.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. EXTENSIONS & SCHEMAS
-- ---------------------------------------------------------------------
create extension if not exists pg_trgm  with schema extensions;  -- "did you mean …?" suggestions
create extension if not exists unaccent with schema extensions;  -- "Peña" matches "Pena"

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------
-- 2. TABLES & TRIGGERS
-- ---------------------------------------------------------------------
create table if not exists private.admins (
    user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.departments (
    id         bigint generated always as identity primary key,
    name       text not null check (char_length(name) between 1 and 80),
    created_at timestamptz not null default now()
);
create unique index if not exists departments_name_ci on public.departments (lower(name));

create table if not exists public.employees (
    id            bigint generated always as identity primary key,
    full_name     text not null check (char_length(full_name) between 1 and 120),
    -- normalized name used for matching: lower-case, no accents/punctuation,
    -- words sorted, so "Dela Cruz, Juan" = "juan dela cruz"
    name_key      text not null check (name_key <> ''),
    department_id bigint not null references public.departments (id) on delete cascade,
    checked_in_at timestamptz,
    created_at    timestamptz not null default now(),
    constraint employees_unique_name_per_department unique (department_id, name_key)
);
create index if not exists employees_checked_in_at on public.employees (checked_in_at desc) where checked_in_at is not null;
create index if not exists employees_name_key_trgm on public.employees using gin (name_key extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------
-- 3. HELPER FUNCTIONS
-- ---------------------------------------------------------------------
-- Collapse runs of spaces and trim: "  Juan   Dela Cruz " -> "Juan Dela Cruz"
create or replace function public.clean_text(p text)
returns text language sql immutable parallel safe set search_path = ''
as $$ select regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g') $$;

create or replace function public.name_key(p text)
returns text language sql immutable parallel safe set search_path = ''
as $$
    select coalesce(string_agg(w, ' ' order by w), '')
    from unnest(regexp_split_to_array(
            btrim(regexp_replace(
                lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p, ''))),
                '[^a-z0-9]+', ' ', 'g')),
            ' ')) as w
    where w <> ''
$$;

create or replace function private.employees_before_write()
returns trigger language plpgsql set search_path = ''
as $$
begin
    new.full_name := public.clean_text(new.full_name);
    new.name_key  := public.name_key(new.full_name);
    return new;
end $$;

drop trigger if exists employees_before_write on public.employees;
create trigger employees_before_write
    before insert or update of full_name on public.employees
    for each row execute function private.employees_before_write();

create or replace function private.require_admin()
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
    if auth.uid() is null or not exists (select 1 from private.admins where user_id = auth.uid()) then
        raise exception 'This account is not an admin of the attendance app.' using errcode = '42501';
    end if;
end $$;

-- ---------------------------------------------------------------------
-- 4. PUBLIC RPC — GUESTS (no sign-in)
-- ---------------------------------------------------------------------
create or replace function public.list_departments()
returns table (id bigint, name text)
language sql stable security definer set search_path = ''
as $$
    select d.id, d.name
    from public.departments d
    where exists (select 1 from public.employees e where e.department_id = d.id)
    order by lower(d.name)
$$;

-- Result "status":
--   checked_in        welcome! (name + department returned)
--   already           this person checked in earlier (checked_in_at returned)
--   wrong_department  exact name found in ONE other department (asks to confirm)
--   not_found         nothing matched; up to 3 similar names in that department
--   invalid           empty / too long name
create or replace function public.check_in(p_name text, p_department_id bigint)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
    v_key   text := public.name_key(p_name);
    v_emp   public.employees%rowtype;
    v_dept  text;
    v_other record;
begin
    if v_key = '' or char_length(coalesce(p_name, '')) > 120 then
        return jsonb_build_object('status', 'invalid');
    end if;

    select * into v_emp
    from public.employees
    where department_id = p_department_id and name_key = v_key
    for update;  -- two taps at once: the second one sees "already"

    if found then
        select name into v_dept from public.departments where id = v_emp.department_id;
        if v_emp.checked_in_at is not null then
            return jsonb_build_object('status', 'already', 'name', v_emp.full_name,
                                      'department', v_dept, 'checked_in_at', v_emp.checked_in_at);
        end if;
        update public.employees set checked_in_at = now() where id = v_emp.id;
        return jsonb_build_object('status', 'checked_in', 'name', v_emp.full_name, 'department', v_dept);
    end if;

    -- same name, different department (only if it is unambiguous)
    if (select count(*) from public.employees where name_key = v_key) = 1 then
        select d.id, d.name into v_other
        from public.employees e join public.departments d on d.id = e.department_id
        where e.name_key = v_key;
        return jsonb_build_object('status', 'wrong_department',
                                  'department_id', v_other.id, 'department', v_other.name);
    end if;

    return jsonb_build_object('status', 'not_found', 'suggestions', coalesce((
        select jsonb_agg(s.full_name order by s.score desc)
        from (
            select e.full_name, extensions.similarity(e.name_key, v_key) as score
            from public.employees e
            where e.department_id = p_department_id
              and extensions.similarity(e.name_key, v_key) >= 0.3
            order by score desc
            limit 3
        ) s), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- 5. PUBLIC RPC — ADMIN ONLY
-- ---------------------------------------------------------------------
create or replace function public.admin_whoami()
returns boolean language plpgsql stable security definer set search_path = ''
as $$
begin
    return auth.uid() is not null and exists (select 1 from private.admins where user_id = auth.uid());
end $$;

-- p_rows: [{"name": "...", "department": "..."}, ...]
-- p_replace = true wipes the whole list (and all check-ins) first.
create or replace function public.admin_import(p_rows jsonb, p_replace boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
    v_added   int := 0;
    v_skipped int := 0;
    v_invalid int := 0;
    v_row     jsonb;
    v_name    text;
    v_dept    text;
    v_dept_id bigint;
begin
    perform private.require_admin();
    if jsonb_typeof(p_rows) is distinct from 'array' then
        raise exception 'Expected a list of rows.' using errcode = '22023';
    end if;
    if jsonb_array_length(p_rows) > 5000 then
        raise exception 'Too many rows (max 5000 per upload).' using errcode = '22023';
    end if;

    if p_replace then
        delete from public.employees;
        delete from public.departments;
    end if;

    for v_row in select * from jsonb_array_elements(p_rows) loop
        v_name := public.clean_text(v_row ->> 'name');
        v_dept := public.clean_text(v_row ->> 'department');
        if public.name_key(v_name) = '' or v_dept = ''
           or char_length(v_name) > 120 or char_length(v_dept) > 80 then
            v_invalid := v_invalid + 1;
            continue;
        end if;

        select id into v_dept_id from public.departments where lower(name) = lower(v_dept);
        if v_dept_id is null then
            insert into public.departments (name) values (v_dept) returning id into v_dept_id;
        end if;

        insert into public.employees (full_name, name_key, department_id)
        values (v_name, public.name_key(v_name), v_dept_id)
        on conflict on constraint employees_unique_name_per_department do nothing;
        if found then v_added := v_added + 1; else v_skipped := v_skipped + 1; end if;
    end loop;

    -- departments left without anyone (e.g. typo fixed) are removed
    delete from public.departments d
    where not exists (select 1 from public.employees e where e.department_id = d.id);

    return jsonb_build_object('added', v_added, 'duplicates', v_skipped, 'invalid', v_invalid);
end $$;

create or replace function public.admin_list_employees()
returns table (id bigint, full_name text, department_id bigint, department text, checked_in_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
    perform private.require_admin();
    return query
        select e.id, e.full_name, d.id, d.name, e.checked_in_at
        from public.employees e join public.departments d on d.id = e.department_id
        order by lower(d.name), lower(e.full_name);
end $$;

create or replace function public.admin_set_checked_in(p_id bigint, p_checked_in boolean)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
    perform private.require_admin();
    update public.employees
    set checked_in_at = case when p_checked_in then coalesce(checked_in_at, now()) else null end
    where id = p_id;
    if not found then
        raise exception 'Guest not found.' using errcode = 'P0002';
    end if;
end $$;

create or replace function public.admin_delete_employee(p_id bigint)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
    perform private.require_admin();
    delete from public.employees where id = p_id;
    delete from public.departments d
    where not exists (select 1 from public.employees e where e.department_id = d.id);
end $$;

create or replace function public.admin_reset_checkins()
returns int language plpgsql volatile security definer set search_path = ''
as $$
declare v_count int;
begin
    perform private.require_admin();
    update public.employees set checked_in_at = null where checked_in_at is not null;
    get diagnostics v_count = row_count;
    return v_count;
end $$;

-- What the big screen polls every couple of seconds.
create or replace function public.live_feed(p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
    perform private.require_admin();
    return jsonb_build_object(
        'total',   (select count(*) from public.employees),
        'arrived', (select count(*) from public.employees where checked_in_at is not null),
        'recent',  coalesce((
            select jsonb_agg(r order by r.checked_in_at desc, r.id desc)
            from (
                select e.id, e.full_name as name, d.name as department, e.checked_in_at
                from public.employees e join public.departments d on d.id = e.department_id
                where e.checked_in_at is not null
                order by e.checked_in_at desc, e.id desc
                limit least(greatest(coalesce(p_limit, 40), 1), 200)
            ) r), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------------
-- 6. SECURITY
-- ---------------------------------------------------------------------
-- Tables: no direct access at all (Supabase grants everything by default).
revoke all on public.departments, public.employees from public, anon, authenticated;
alter table public.departments enable row level security;
alter table public.employees   enable row level security;

-- Functions: start from zero, then allow exactly what each role needs.
revoke all on all functions in schema private from public, anon, authenticated;
revoke all on function
    public.clean_text(text), public.name_key(text),
    public.list_departments(), public.check_in(text, bigint),
    public.admin_whoami(), public.admin_import(jsonb, boolean), public.admin_list_employees(),
    public.admin_set_checked_in(bigint, boolean), public.admin_delete_employee(bigint),
    public.admin_reset_checkins(), public.live_feed(int)
from public, anon, authenticated;

grant execute on function public.list_departments(), public.check_in(text, bigint)
    to anon, authenticated;
grant execute on function
    public.admin_whoami(), public.admin_import(jsonb, boolean), public.admin_list_employees(),
    public.admin_set_checked_in(bigint, boolean), public.admin_delete_employee(bigint),
    public.admin_reset_checkins(), public.live_feed(int)
to authenticated;

-- =====================================================================
-- ADMIN STEP (run once, after creating the admin user in
-- Authentication → Users → Add user). Replace the email, then run:
--
--   insert into private.admins (user_id)
--   select id from auth.users where email = 'admin@yourcompany.com'
--   on conflict do nothing;
-- =====================================================================
