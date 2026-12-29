// The worker supplies fixed queries. Only values come from the request.
export async function database(query){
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
