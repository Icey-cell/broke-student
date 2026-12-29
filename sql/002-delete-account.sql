-- Runtime gets one operation, never general DELETE access.
create function broke_student.delete_own_account(account_id text, verifier text, expected_revision integer)
returns boolean language plpgsql security definer
set search_path = ''
as $$
begin
 if account_id is distinct from nullif(current_setting('broke_student.vault_id',true),'')
    or account_id is null or expected_revision < 1 then return false; end if;
 delete from broke_student.vaults
  where id=account_id and proof=verifier and revision=expected_revision;
 return found;
end;
$$;
revoke all on function broke_student.delete_own_account(text,text,integer) from public, anon, authenticated;
grant execute on function broke_student.delete_own_account(text,text,integer) to bs_runtime;
