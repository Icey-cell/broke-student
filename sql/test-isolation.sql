-- Test database ONLY. Run as a role allowed to SET ROLE bs_runtime.
-- Intentionally refuse to run if any records already exist.
begin;
do $$ begin
 if exists (select 1 from broke_student.vaults) then raise exception 'Expected an empty test database'; end if;
 if has_schema_privilege('anon','broke_student','usage') or has_schema_privilege('authenticated','broke_student','usage')
 then raise exception 'Unexpected access to private schema'; end if;
end $$;
insert into broke_student.vaults(id,proof,data) values ('fixture-a','a','a'), ('fixture-b','b','b');
set local role bs_runtime;
do $$
begin
 if exists(select id from broke_student.vaults) then raise exception 'Missing scope leaked rows'; end if;
 perform set_config('broke_student.vault_id','fixture-a',true);
 if (select count(id) from broke_student.vaults) <> 1 then raise exception 'Wrong scope count'; end if;
 if not exists(select id from broke_student.vaults where id='fixture-a') then raise exception 'Missing own row'; end if;
 update broke_student.vaults set data='blocked' where id='fixture-b';
 if found then raise exception 'Unexpected update'; end if;
 update broke_student.vaults set data='ok',revision=revision+1 where id='fixture-a';
 if not found then raise exception 'Own update failed'; end if;
 begin
  insert into broke_student.vaults(id,proof,data) values ('fixture-c','c','c');
  raise exception 'Unexpected insert';
 exception when insufficient_privilege then null; end;
 begin
  delete from broke_student.vaults where id='fixture-a';
  raise exception 'Unexpected delete';
 exception when insufficient_privilege then null; end;
 perform set_config('broke_student.vault_id','fixture-c',true);
 insert into broke_student.vaults(id,proof,data) values ('fixture-c','c','c') on conflict(id) do nothing;
end $$;
rollback;
