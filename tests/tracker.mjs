// Run from the repository root with Node 22.13+ using node tests/tracker.mjs.
// All financial records and login material in this test are synthetic.
import { readFileSync } from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import app from '../dist/server/index.js'
const source=readFileSync('index.html','utf8')
const slice=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)))
const sample={currency:'EUR',items:[{wallet:'Bank',amount:35,cat:'Savings',goalId:'test'},{amount:50,cat:'Food'}],wallets:['Bank','Travel'],startingBalances:[{wallet:'Bank',amount:100,month:'2026-12'},{wallet:'Cash Wallet',amount:200,month:'2026-12'},{wallet:'Travel',amount:60,month:'2026-11'}],goals:[{id:'test',preferredWallet:'Bank'}],plans:[{w:'Bank'}]}
const walletScenario=new Function('state', "let walletFilter='Bank';"+slice('const defaultWallet=','const budgets=')+slice('function removeWalletData','function deleteWallet')+';return {removeWalletData,wallets,wallet,filter:()=>walletFilter}')(sample)
const {removeWalletData,wallets,wallet,filter}=walletScenario
removeWalletData('Bank','Cash Wallet')
assert.equal(sample.startingBalances[0].amount,300)
assert.equal(sample.goals[0].preferredWallet,'Cash Wallet')
assert.equal(sample.plans[0].w,'Cash Wallet')
assert.equal(filter(),'')
assert.equal(sample.items.length,2)
removeWalletData('Cash Wallet','Travel')
assert.deepEqual(wallets(),['Travel'])
assert.equal(sample.items.every(x=>wallet(x)==='Travel'),true)
assert.equal(sample.startingBalances.length,2)
assert.equal(sample.startingBalances.reduce((a,b)=>a+b.amount,0),360)
assert.throws(()=>removeWalletData('Travel','Travel'))
console.log('Wallet moves and last-wallet protection passed')
const sqlite=new DatabaseSync(':memory:')
sqlite.exec('CREATE TABLE vaults (id text PRIMARY KEY,proof text NOT NULL,data text NOT NULL,revision integer NOT NULL DEFAULT 1)')
const DB={prepare(sql){const s=sqlite.prepare(sql);return {bind(...a){return {first:()=>s.get(...a),run:()=>({meta:s.run(...a)})}}}}}
async function call(a,action,data,nextSecret,backup){
 const origin='https://example.invalid'
 const body=JSON.stringify({id:a.id,secret:a.secret,action,data,nextSecret,backup,rev:a.rev})
 const r=await app.fetch(new Request(origin+'/vault',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body}),{DB,verifiedId:a.id})
 assert.equal(r.status,200,action)
 return r.json()
}
const methods=new Function('vault','const encoder=new TextEncoder(),hex=buf=>[...new Uint8Array(buf)].map(n=>n.toString(16).padStart(2,"0")).join("");'+slice('async function accountId','async function vault')+';return {derive,pack,unpack,recoverRecords}')(call)
const {derive,pack,unpack,recoverRecords}=methods
const kit={},name='fictional_test'
const start=await derive(name,'example password for testing',kit)
await call(start,'create',await pack(start.cipher,JSON.stringify(sample)),undefined,kit.backup)
const {access,records}=await recoverRecords(name,kit.code)
assert.deepEqual(records,sample)
const newKit={},next=await derive(name,'another password for testing',newKit)
await call(access,'reset',await pack(next.cipher,JSON.stringify(records)),next.secret,newKit.backup)
const updated=await call(next,'login')
assert.deepEqual(await unpack(next.cipher,updated.data),sample)
assert.deepEqual((await recoverRecords(name,newKit.code)).records,sample)
console.log('Fictional vault creation, recovery, password reset, new login and new key passed')

// Local checks use a substitute SQL adapter. No database connection or network requests.
const {createHash}=await import('node:crypto')
const api=readFileSync('api/vault.js','utf8')
const reserve=new Function('createHash',api.slice(api.indexOf('async function reserveAttempt'),api.indexOf('let sql'))+';return reserveAttempt')(createHash)
const counts=new Map()
async function fakeSQL(sql,...params){
 if(sql[0].includes('WITH expired')){
  return [params[1],params[3]].map(scope=>{
   assert.match(scope,/^[0-9a-f]{64}$/)
   const attempts=(counts.get(scope)||0)+1
   counts.set(scope,attempts)
   return {scope,attempts}
  })
 }
 assert(sql[0].includes('UPDATE broke_student.attempts'))
 for(const k of params)counts.set(k,Math.max(0,counts.get(k)-1))
}
for(let i=0;i<20;i++){
 const grant=await reserve(fakeSQL,'fixture','fixture-browser','login')
 assert(grant.allowed)
 await grant.release()
}
for(let i=1;i<=13;i++)assert.equal((await reserve(fakeSQL,'fixture','fixture-browser','login')).allowed,i<=12)
assert.equal((await reserve(fakeSQL,'fixture','fixture-browser','recover')).allowed,true)
console.log('Simulated rate limit, success release and separate recovery scope passed')
const currency={options:[{value:'USD'},{value:'EUR'}]}
const amountLabel=new Function('currency','state',slice('const currencyCode=','const money=')+slice('const amount=n=>','// Category decoration')+';return amount')(currency,sample)
assert.match(amountLabel(),/Amount \(EUR\)/)
sample.currency=undefined
assert.match(amountLabel(),/Amount \(USD\)/)
assert.equal(await (await app.fetch(new Request('https://example.invalid/'),{})).text(),source)
console.log('Currency and dashboard source consistency passed')

// Simulate fresh page loads with a shared structured-clone device store.
{
 let saved,choice,now=Date.now()
 const store=async value=>{
  if(value===undefined)return structuredClone(saved)
  saved=structuredClone(value)
 }
 const storage={setItem:(k,v)=>choice=v,getItem:()=>choice}
 const load=()=>new Function('pack','unpack','deviceSession','localStorage','Date',
  "const modeKey='bs-access-v1';"+slice('const sessionDuration=','function checkSession()')+
  ';return {remember,readSession,forgetSession}')(pack,unpack,store,storage,{now:()=>now})
 const session=load()
 await session.remember({...next,name})
 assert.equal(choice,'member')
 assert.equal(saved.wrap.extractable,false)
 assert.equal(saved.cipher.extractable,false)
 assert.deepEqual(Object.keys(saved).sort(),['cipher','proof','wrap'])
 const expiry=now+30*86400000
 now=expiry-1
 const restored=await load().readSession()
 assert.equal(restored.until,expiry)
 assert.deepEqual(await unpack(restored.cipher,(await call(restored,'login')).data),records)
 now=expiry
 await assert.rejects(load().readSession(),/expired/)
 assert.equal(choice,'prompt')
 assert.equal(saved,null)
 await session.remember({...next,name})
 await load().forgetSession()
 await assert.rejects(load().readSession(),/Log in/)
 assert.equal(choice,'prompt')
 await session.remember({...start,name})
 const stale=await load().readSession()
 const origin='https://example.invalid'
 const response=await app.fetch(new Request(origin+'/vault',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({action:'login',id:stale.id,secret:stale.secret})}),{DB})
 assert.equal(response.status,401)
 console.log('PASS remembered login after reload, fixed 30-day expiry, logout and rejection after password reset')
}
