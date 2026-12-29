// Local-only test environment. No credentials, network access or persistent records.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import app from '../dist/server/index.js'
import {database} from '../database.js'
import {registrationUsername} from '../registration.js'

const source=readFileSync('index.html','utf8')
function part(a,b){
 const begin=source.indexOf(a),end=source.indexOf(b,begin)
 assert(begin>=0&&end>begin,a)
 return source.slice(begin,end)
}
for(const m of source.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(m[1])
const cryptoSource='const encoder=new TextEncoder(),hex=buf=>Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,"0")).join("");'+part('async function accountId','async function vault')
const {derive,pack,unpack,backupText,readBackup,validateFile}=new Function(cryptoSource+
 part('const backupLimit=', 'function backupPayload')+';return {derive,pack,unpack,backupText,readBackup,validateFile}')()
const state={currency:'USD',items:[{date:'2026-12-17',amount:500,inc:false,note:'Fictional coffee',cat:'Food',wallet:'Cash',labels:['café'],schedule:{day:17,next:'2027-01-17'}}],limits:{'2026-12':1400},
 goals:[{name:'Laptop',target:100000,saved:0}],archivedGoals:[],categories:[{name:'Media',inc:false}],wallets:['Cash'],startingBalances:[{wallet:'Cash',amount:2000,month:'2026-12'}],plans:[{name:'Food',month:'2026-12',amount:800}],homeOrder:[1,0,3,2],dismissed:['fake']}
const p={theme:'dark',motion:'auto',state}
const password='fictional backup password'
const raw=await backupText(validateFile(p),password)
assert.deepEqual(await readBackup(raw,password),p)
assert(!raw.includes('Fictional coffee'))
await assert.rejects(readBackup(raw,password+'?'))
const edited=JSON.parse(raw)
edited.data=(edited.data[0]==='a'?'b':'a')+edited.data.slice(1)
await assert.rejects(readBackup(JSON.stringify(edited),password))
for(const invalid of [{items:[{}]},{items:[{...state.items[0],date:'2026-02-30'}]},{homeOrder:[4,1,2,3]},{limits:{bad:'text'}},{currency:'XXX<script>'},{prototype:1}]){
 assert.throws(()=>validateFile({...p,state:{...state,...invalid}}))
}
let blocked=true,storage=null
const ui={saveWarning:{hidden:true},saveReason:{},resolveSync:{},sync:{}}
const localStorage={getItem:()=>storage,setItem:(key,value)=>{if(blocked)throw Error('quota');storage=value}}
const guest=new Function('state','localStorage','$','const key="student-v1",account=null,conflict=null,failed=false;'+
 part('let guestBaseline=', 'function backupDialog')+part('function statusLine','const resolveSync=')+
 ';const resolveSync={};return guestSave')(state,localStorage,k=>ui[k])
assert(!guest());assert(!ui.saveWarning.hidden);assert.match(ui.sync.textContent,/not saved/)
blocked=false;assert(guest());assert(ui.saveWarning.hidden);assert.deepEqual(JSON.parse(storage),state)
storage='changed in another tab';assert(!guest());assert.equal(storage,'changed in another tab')
console.log('Encrypted backup round trip, wrong password, tampering, validation, quota, retry and second-tab protection passed')

// Exercise the Vercel handler with an isolated database.
const postgresTest=process.argv.includes('--postgres')?await import('./postgres.mjs'):null
const db=new DatabaseSync(':memory:')
db.exec('create table vaults(id text primary key,proof text not null,data text not null,revision integer not null default 1)')
const config={SCOPED_VAULTS:'true',DATABASE_URL:'postgres://bs_runtime.fake:dummy@test.pooler.supabase.com:6543/postgres'}
async function pool(){return [{attempts:1}]}
pool.unsafe=(sql,args)=>{const s=db.prepare(sql.replaceAll('broke_student.','').replace(/\$\d+/g,'?'));return sql.startsWith('SELECT')?s.all(...args):{count:s.run(...args).changes}}
pool.begin=async fn=>{
 let scope=null
 let restricted=false
 async function tx(parts,id,proof,rev){
  if(parts[0]==='SET LOCAL ROLE bs_runtime'){restricted=true;return}
  assert(restricted)
  if(parts[0].includes('broke_student.attempts'))return [{attempts:1}]
  if(parts[0].includes('delete_own_account'))return [{deleted:scope===id&&db.prepare('delete from vaults where id=? and proof=? and revision=?').run(id,proof,rev).changes===1}]
  assert.match(parts[0],/set_config/);scope=id
 }
 tx.unsafe=(sql,args)=>{
  assert(restricted&&scope&&args.includes(scope))
  const stmt=db.prepare(sql.replaceAll('broke_student.','').replace(/\$\d+/g,'?'))
  if(sql.startsWith('SELECT'))return stmt.all(...args)
  return {count:stmt.run(...args).changes}
 }
 return fn(tx)
}
const api=readFileSync('api/vault.js','utf8')
const handler=new Function('createHash','database','app','registrationUsername','process','postgres',
 api.slice(api.indexOf('const supabaseCA')).replace('export default async function handler','async function handler')+';return handler'
)(createHash,database,app,registrationUsername,{env:config},()=>postgresTest?.client??pool)
async function call(payload,status=200,origin='https://fixture.invalid'){
 const res={setHeader(){},status(n){this.code=n;return this},json(v){this.result=v}}
 await handler({method:'POST',headers:{host:'fixture.invalid',origin,'content-type':'application/json'},body:payload},res)
 assert.equal(res.code,status,payload.action)
 return res.result
}
async function make(username,records){
 const kit={}
 const {id,secret,cipher}=await derive(username.toLowerCase(),'unique mock password '+username,kit)
 const data=await pack(cipher,JSON.stringify(records))
 return {create:{id,secret,action:'create',backup:kit.backup,data,username},login:{action:'login',id,secret},cipher,kit}
}
if(postgresTest)assert.equal((await call({action:'check'})).status,'connected')
const a=await make('first_user',state),b=await make('second_user',{...state,items:[]})
await call(a.create,503)
config.REGISTRATION_ENABLED='true'
await call(a.create,403,'https://untrusted.invalid')
await call({...a.create,id:b.create.id},400)
await call({...a.create,username:undefined},400)
await call({...a.create,username:'bad name'},400)
await call(a.create)
await call(b.create)
await call((await make('FIRST_User',state)).create,409)
await call(a.create,409)
assert.deepEqual(await unpack(a.cipher,(await call(a.login)).data),state)
assert.deepEqual((await unpack(b.cipher,(await call(b.login)).data)).items,[])
await call({...a.login,id:b.login.id},401)
await call({...a.login,id:b.login.id,action:'save',data:a.create.data,rev:1},401)
await call({...a.login,action:'recover'},401)
await call({...a.login,action:'save',data:a.create.data,rev:1})
await call({...a.login,action:'save',data:a.create.data,rev:1},409)
assert.equal((await call(b.login)).revision,1)
const old=await make('legacy_name',state)
const proof=Array.from(createHash('sha256').update(old.login.secret).digest()).join('.')
if(postgresTest)await postgresTest.loadLegacy(old.login.id,proof,old.create.data)
else db.prepare('insert into vaults(id,proof,data) values (?,?,?)').run(old.login.id,proof,old.create.data)
assert.deepEqual(await unpack(old.cipher,(await call(old.login)).data),state)
assert.equal((await call(old.login)).hasRecovery,false)
await call(old.create,409)
// Recovery must preserve records, retire both old credentials and leave B untouched.
const {recoveryAccess}=new Function(cryptoSource+';return {recoveryAccess}')()
const first=await recoveryAccess(a.create.username,a.kit.code)
const recovered=await call({action:'recover',id:first.id,secret:first.secret})
const rotated={}
const next=await derive(a.create.username,'different fictional password',rotated)
const reset={action:'reset',id:first.id,secret:first.secret,rev:recovered.revision,
 nextSecret:next.secret,backup:rotated.backup,data:await pack(next.cipher,JSON.stringify(state))}
await call({...reset,rev:1},409)
await call(reset)
await call(a.login,401)
await call({action:'recover',id:first.id,secret:first.secret},401)
const replacement=await recoveryAccess(a.create.username,rotated.code)
const newRecords=await call({action:'recover',id:replacement.id,secret:replacement.secret})
assert.deepEqual(await unpack(next.cipher,newRecords.data),state)
assert.deepEqual(await unpack(next.cipher,(await call({...a.login,secret:next.secret})).data),state)
assert.deepEqual((await unpack(b.cipher,(await call(b.login)).data)).items,[])
console.log('PASS old key and password retired, new credentials usable, unrelated account unchanged')
const disposable=await make('delete_me',state)
await call(disposable.create)
const removal={...disposable.login,rev:1,action:'delete',confirmation:'DELETE'}
await call(removal,403,'https://untrusted.invalid')
await call({...removal,confirmation:''},400)
await call({...removal,secret:b.login.secret},409)
await call({...removal,id:b.login.id},409)
await call({...removal,rev:2},409)
await call(disposable.login)
assert.equal((await call(removal)).deleted,true)
await call(disposable.login,401)
await call(removal,409)
await call(b.login)
console.log('PASS confirmed deletion, wrong password, stale revision, other user and repeat requests')
delete config.SCOPED_VAULTS
await call(removal,503)
await call(a.create,503)
assert.equal((await call({action:'check'})).status,'connected')
assert.deepEqual(await unpack(old.cipher,(await call(old.login)).data),state)
await call({...a.login,id:b.login.id},401)
await call({...old.login,action:'save',rev:1,data:old.create.data})
assert.equal((await call(old.login)).revision,2)
await call({...old.login,action:'save',rev:1,data:old.create.data},409)
console.log('PASS existing database login, save, isolation, revision and closed sign-up')
if(postgresTest)await postgresTest.finish()
db.close()
console.log('Closed registration, origin, mismatched ID, case-insensitive duplicates, legacy login, two-user isolation, invalid recovery and revision conflicts passed')
