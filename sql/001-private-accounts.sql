-- Apply once in a dedicated test project first. Never put a password in this file.
begin;
create schema if not exists broke_student;
create table if not exists broke_student.vaults (
  id text primary key, proof text not null, data text not null, revision integer not null default 1
);
create table if not exists broke_student.attempts (
  scope text primary key, bucket bigint not null, attempts integer not null
);

-- Do not invent creation or activity dates for existing users.
alter table broke_student.vaults add column if not exists created_at timestamptz;
alter table broke_student.vaults add column if not exists changed_at timestamptz;
alter table broke_student.vaults alter column created_at set default now();
create or replace function broke_student.stamp_write() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 new.changed_at := now();
 return new;
end;
$$;
revoke all on function broke_student.stamp_write() from public, anon, authenticated;
drop trigger if exists stamp_write on broke_student.vaults;
create trigger stamp_write before insert or update on broke_student.vaults
 for each row execute function broke_student.stamp_write();

-- A new login with no password cannot connect until provisioned separately.
-- Fail if a similarly named role already exists. Do not reuse an unknown login.
create role bs_runtime login nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
revoke all on schema broke_student from public, anon, authenticated;
revoke all on broke_student.vaults, broke_student.attempts from public, anon, authenticated;
grant usage on schema broke_student to bs_runtime;
grant select (id,proof,data,revision), insert (id,proof,data), update (proof,data,revision)
 on broke_student.vaults to bs_runtime;
grant select,insert,update,delete on broke_student.attempts to bs_runtime;
alter table broke_student.vaults enable row level security;
alter table broke_student.attempts enable row level security;
create policy own_vault on broke_student.vaults for all to bs_runtime
 using (id = (select current_setting('broke_student.vault_id', true)))
 with check (id = (select current_setting('broke_student.vault_id', true)));
-- A restrictive policy also limits future permissive policies on this role.
create policy require_scope on broke_student.vaults as restrictive for all to bs_runtime
 using (id = (select current_setting('broke_student.vault_id', true)))
 with check (id = (select current_setting('broke_student.vault_id', true)));
create policy runtime_counters on broke_student.attempts for all to bs_runtime
 using (true) with check (true);
commit;
