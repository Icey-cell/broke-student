// Disposable PostgreSQL only. Never reads a connection string or connects to Supabase.
import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const pg=new PGlite()
const sql=file=>readFileSync('sql/'+file+'.sql','utf8')
const schema=sql('001-private-accounts')
await pg.exec('create role anon; create role authenticated;')
await pg.exec(schema)
await pg.exec(sql('002-delete-account'))
await pg.exec(sql('test-isolation'))
await pg.exec(`begin;
 insert into broke_student.vaults(id,proof,data) values ('only-a','dummy','dummy');
 set local role bs_runtime;
 do $$ begin
 if broke_student.delete_own_account('only-a','dummy',1) then raise exception 'Missing scope'; end if;
 perform set_config('broke_student.vault_id','only-b',true);
 if broke_student.delete_own_account('only-a','dummy',1) then raise exception 'Wrong scope'; end if;
 end $$; rollback;`)
assert.equal((await pg.query('select count(*)::int n from broke_student.vaults')).rows[0].n,0)
for(const name of ['anon','authenticated']){
 await pg.exec('set role '+name)
 await assert.rejects(pg.query('select id from broke_student.vaults'),e=>e.code==='42501')
 await pg.exec('reset role')
}
console.log('PASS PostgreSQL policies, own access, denied cross-account changes, no-scope and public role restrictions')

// Repeat against the earlier table definition with a populated row.
const migrationDb=new PGlite()
try{
 await migrationDb.exec(`
 create role anon; create role authenticated;
 create schema broke_student;
 create table broke_student.vaults(id text primary key,proof text not null,data text not null,revision integer not null default 1);
 create table broke_student.attempts(scope text primary key,bucket bigint not null,attempts integer not null);
 insert into broke_student.vaults values('fixture','old-proof','opaque-fixture',8);
 `)
 const read=async()=> (await migrationDb.query('select id,proof,data,revision from broke_student.vaults')).rows
 const before=await read()
 await migrationDb.exec(schema)
 assert.deepEqual(await read(),before)
 const report=(await migrationDb.query(sql('founder-summary'))).rows[0].summary
 assert.equal(report.accounts,1);assert.equal(report.new7,0);assert.equal(report.updated7,0)
 console.log('PASS existing account and revision preserved, founder counts verified')
}finally{await migrationDb.close()}

function asClient(client){
 const run=async(text,values)=>{
  const result=await client.query(text,values)
  return Object.assign(result.rows,{count:result.affectedRows})
 }
 const tagged=(parts,...values)=>run(parts.reduce((all,part,i)=>all+(i?'$'+i:'')+part,''),values)
 tagged.unsafe=run
 return tagged
}
export const client=asClient(pg)
client.begin=async fn=>{
 const result=await pg.transaction(async tx=>{
  const value=await fn(asClient(tx))
  assert.equal((await tx.query('select current_user as role')).rows[0].role,'bs_runtime')
  return value
 })
 const [row]=(await pg.query("select current_user as role, nullif(current_setting('broke_student.vault_id',true),'') is null as cleared")).rows
 assert.equal(row.role,'postgres')
 assert.equal(row.cleared,true)
 return result
}
export async function loadLegacy(id,proof,data){
 await pg.exec('reset role')
 await pg.query('insert into broke_student.vaults(id,proof,data) values ($1,$2,$3)',[id,proof,data])
}
export async function finish(){
 await pg.exec('reset role')
 const report=(await pg.query(sql('founder-summary'))).rows[0].summary
 assert.equal(report.accounts,3)
 assert.equal(report.recovery,2)
 assert.equal(report.updated7,3)
 await pg.close()
 console.log('PASS PostgreSQL handler integration, transaction scope reset and aggregate reporting')
}
