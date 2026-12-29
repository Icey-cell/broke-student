-- Run as the project owner in the private Supabase SQL Editor after migration.
-- Only aggregate counts leave this query. Changes include resets and key updates.
select json_build_object(
 'accounts',count(*),
 'new7',count(*) filter(where created_at >= now()-interval '7 days'),
 'updated7',count(*) filter(where changed_at >= now()-interval '7 days'),
 'updated30',count(*) filter(where changed_at >= now()-interval '30 days'),
 'recovery',count(*) filter(where left(data,3)='R1:'),
 'dbBytes',pg_database_size(current_database()),
 'asOf',now()
) as summary from broke_student.vaults;
