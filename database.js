// The worker supplies fixed queries. Only values come from the request.
export async function database(query){
 await query('CREATE SCHEMA IF NOT EXISTS broke_student')
 await query('CREATE TABLE IF NOT EXISTS broke_student.vaults (id text PRIMARY KEY, proof text NOT NULL, data text NOT NULL, revision integer NOT NULL DEFAULT 1)')
 await query('CREATE TABLE IF NOT EXISTS broke_student.attempts (scope text PRIMARY KEY, bucket bigint NOT NULL, attempts integer NOT NULL)')
 return {prepare(sql){
   let i=0
   const statement=sql.replace(/\bvaults\b/g,'broke_student.vaults')
     .replaceAll('?',()=>'$'+(++i))
     .replace('INSERT OR IGNORE','INSERT')+
     (sql.startsWith('INSERT')?' ON CONFLICT (id) DO NOTHING':'')
   return {bind(...values){
     return {
       async first(){return (await query(statement,values))[0]},
       async run(){return {meta:{changes:(await query(statement,values)).count}}}
     }
   }}
 }}
}
