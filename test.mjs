import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import app from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_accounts.sql','utf8'))
const DB={prepare(sql){return {bind(...args){const q=db.prepare(sql);return {first:()=>q.get(...args),run:()=>({meta:q.run(...args)})}}}}}
const fetch=async(path,opts)=>app.fetch(new Request('https://example.org'+path,{...opts,headers:{...opts.headers,Origin:'https://example.org'}}),{DB})
const {derive,vault,pack,unpack,recoverRecords,recoveryAccess}=new Function('fetch','$',readFileSync('login.js','utf8').split('function save()')[0]+';return {derive,vault,pack,unpack,recoverRecords,recoveryAccess}')(fetch,()=>null)
let a=await derive('student',crypto.randomUUID()),b=await derive('student',crypto.randomUUID())
let data=await pack(a.cipher,'{"items":[100]}')
a.rev=(await vault(a,'create',data)).revision
await assert.rejects(vault(b,'login'))
await assert.rejects(vault(b,'create',data))
assert.deepEqual(await unpack(a.cipher,(await vault(a,'login')).data),{items:[100]})
await assert.rejects(unpack(b.cipher,data))
await vault(a,'save',await pack(a.cipher,'{"items":[200]}'))
await assert.rejects(vault(a,'save',data))
assert.deepEqual(await unpack(a.cipher,(await vault(a,'login')).data),{items:[200]})
console.log('account tests passed')
const rotated=await pack(b.cipher,'{"items":[200]}')
await assert.rejects(vault(a,'rotate',rotated,b.secret))
a.rev=2
assert.equal((await vault(a,'rotate',rotated,b.secret)).revision,3)
await assert.rejects(vault(a,'login'))
assert.deepEqual(await unpack(b.cipher,(await vault(b,'login')).data),{items:[200]})
console.log('password change and stale session checks passed')

// Enroll a legacy account without rewriting its financial records.
const user='existing',kit={},nextKit={}
const original=await derive(user,crypto.randomUUID(),kit)
const records={currency:'INR',items:[{amount:5000,note:'Momos'}],limits:{},wallets:['UPI']}
original.rev=(await vault(original,'create',await pack(original.cipher,JSON.stringify(records)))).revision
assert.equal((await vault(original,'login')).hasRecovery,false)
await assert.rejects(recoverRecords(user,kit.code))
await assert.rejects(vault({...original,secret:'0'.repeat(64)},'enroll',undefined,undefined,kit.backup))
original.rev=(await vault(original,'enroll',undefined,undefined,kit.backup)).revision
const stored=db.prepare('SELECT data FROM vaults WHERE id=?').get(original.id)
assert.ok(!stored.data.includes(kit.code)&&!stored.data.includes('Momos'))
assert.equal((await vault(original,'login')).hasRecovery,true)
assert.deepEqual((await recoverRecords(user,kit.code)).records,records)
await assert.rejects(recoverRecords('other',kit.code))
await assert.rejects(recoverRecords(user,'A'.repeat(32)))
await assert.rejects(vault(original,'recover'))
const stale=await recoveryAccess(user,kit.code)
await assert.rejects(vault(stale,'login'))
const old=(await recoverRecords(user,kit.code)).access
records.items[0].amount=8000
original.rev=(await vault(original,'save',await pack(original.cipher,JSON.stringify(records)))).revision
const next=await derive(user,crypto.randomUUID(),nextKit)
const encrypted=await pack(next.cipher,JSON.stringify(records))
const reset=access=>vault(access,'reset',encrypted,next.secret,nextKit.backup)
await assert.rejects(reset(old))
await assert.rejects(reset(original))
const recovered=await recoverRecords(user,kit.code.toLowerCase().replaceAll('-',' '))
assert.deepEqual(recovered.records,records)
const concurrent=await Promise.allSettled([reset(recovered.access),reset(recovered.access)])
assert.equal(concurrent.filter(x=>x.status==='fulfilled').length,1)
await assert.rejects(recoverRecords(user,kit.code))
await assert.rejects(vault(original,'login'))
await assert.rejects(vault({...original,rev:original.rev+1},'save',encrypted))
assert.deepEqual((await recoverRecords(user,nextKit.code)).records,records)
assert.deepEqual(await unpack(next.cipher,(await vault(next,'login')).data),records)
console.log('Recovery, encrypted records, concurrent resets and old device checks passed')
