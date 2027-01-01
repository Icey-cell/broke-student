// node tests/usage.mjs — uses disposable IDs, fake storage, and stubbed requests only.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {runInNewContext, Script} from 'node:vm'
import {analyticsConfig, events, withUsage} from '../analytics.mjs'
import usage from '../api/usage.js'

const env = {POSTHOG_PROJECT_TOKEN:'phc_example000000000000', POSTHOG_REGION:'us', VERCEL_ENV:'production'}
assert.equal(analyticsConfig({...env, VERCEL_ENV:'preview'}), null)
assert.equal(analyticsConfig({...env, POSTHOG_PROJECT_TOKEN:'phx_private_example'}), null)
assert.equal(analyticsConfig({...env, POSTHOG_REGION:'elsewhere'}), null)
assert.equal(analyticsConfig({...env, POSTHOG_REGION:'eu'}).endpoint, 'https://eu.i.posthog.com/i/v0/e/')
const storage = new Map(), sent = []
let now = Date.now()
const origin = 'https://brokestudent.app'
async function load(welcome, host=origin) {
  const html = withUsage(await readFile(welcome?'welcome.html':'index.html','utf8'), welcome)
  const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1])
  for (const js of scripts) new Script(js)
  assert(!html.includes(env.POSTHOG_PROJECT_TOKEN))
  const on = {}, input = {addEventListener:(name,fn)=>on[name]=fn}
  const client = {
    crypto, Date:{now:()=>now}, navigator:{onLine:true}, location:{origin:host},
    localStorage:{
      getItem:k=>storage.get(k)??null, setItem:(k,v)=>storage.set(k,v), removeItem:k=>storage.delete(k)
    },
    addEventListener:(name,fn)=>on[name]=fn,
    document:{
      getElementById:()=>input, addEventListener:(name,fn)=>on[name]=fn,
      querySelectorAll:q=>[{addEventListener:(_,fn)=>on[q]=fn}]
    },
    fetch:async (url,options)=>sent.push({url,options,...JSON.parse(options.body)})
  }
  client.window = client
  runInNewContext(scripts.find(js=>js.includes('window.bsUsage =')), client)
  on.DOMContentLoaded?.()
  return {client, input, on, html}
}
const welcome = await load(true)
assert.equal(sent.length,0)
assert.equal(welcome.input.checked,false)
welcome.input.checked = true
welcome.on.change()
welcome.on['a[href="/?guest=1"]']()
const tracker = await load(false)
const emit = tracker.client.bsUsage.emit
emit('dashboard_viewed')
tracker.client.bsUsage.open()
emit('transaction_started')
emit('private memo')
assert.deepEqual(sent.map(x=>x.event),['welcome_viewed','start_clicked','tracker_opened','dashboard_viewed','transaction_started'])
assert.equal(new Set(sent.map(x=>x.session)).size,1)
assert.equal(new Set(sent.map(x=>x.browser)).size,1)
assert.equal(sent[0].url,'/api/usage')
assert.equal(sent[0].options.credentials,'omit')
assert.deepEqual(Object.keys(JSON.parse(sent[0].options.body)),['event','time','browser','session'])

// Run the transformed guest and member save paths. A failed write cannot count as a save.
const saveCode = tracker.html.match(/function save\(event\)\{[\s\S]*?\n\}/)[0]
const syncCode = tracker.html.match(/function syncNow\(event\)\{[\s\S]*?\n\}/)[0]
const ctx = {window:tracker.client, box:{close(){}},render(){},account:null,guestSave:()=>false,
  writeChain:Promise.resolve(),writing:0,state:{memo:'private memo',amount:525252},
  statusLine(){},flushQueue(){},alert(){},pack:async()=>1,checkpoint(){throw Error()}}
runInNewContext(saveCode+'\n'+syncCode,ctx)
ctx.save('expense_added')
assert.equal(sent.length,5)
ctx.guestSave=()=>true
ctx.save('expense_added')
assert.equal(sent.length,6)
ctx.account={}
ctx.save('wallet_created')
await ctx.writeChain
assert.equal(sent.length,6)
ctx.checkpoint=()=>{}
ctx.save('wallet_created')
await ctx.writeChain
assert.equal(sent.at(-1).event,'wallet_created')
assert.doesNotMatch(JSON.stringify(sent),/private memo|amount|525252/)
now+=86400000
emit('insights_viewed')
assert.notEqual(sent[0].session,sent.at(-1).session)
assert.equal(sent[0].browser,sent.at(-1).browser)
const count = sent.length
tracker.client.navigator.doNotTrack='1'
emit('goal_created')
tracker.client.navigator.doNotTrack='0'
tracker.client.navigator.globalPrivacyControl=true
emit('goal_created')
tracker.client.navigator.globalPrivacyControl=false
tracker.client.navigator.onLine=false
emit('goal_created')
tracker.client.navigator.onLine=true
tracker.input.checked=false
tracker.on.change()
welcome.client.bsUsage.emit('welcome_viewed')
assert.equal(storage.size,0)
assert.equal(sent.length,count)
assert.equal((await load(true,'https://preview.example')).client.bsUsage,undefined)
welcome.input.checked=true
welcome.on.change()
assert.notEqual(sent.at(-1).browser,sent[0].browser)
now+=91*86400000
assert.equal((await load(true)).input.checked,false)
assert.equal(storage.size,0)

const headers={origin,host:'brokestudent.app','content-type':'application/json','x-forwarded-for':'192.0.2.5'}
const body=JSON.parse(sent[0].options.body)
const res={setHeader(){},status(code){this.code=code;return this},end(){return this.code}}
const call=(data=body,h=headers)=>usage({method:'POST',body:data,headers:h},res)
const outgoing=[]
globalThis.fetch=async (url,options)=>{outgoing.push({url,options});return {ok:true}}
Object.assign(process.env,env,{VERCEL_ENV:'preview'})
assert.equal(await call(),404)
Object.assign(process.env,env)
assert.equal(await call(body,{...headers,origin:'https://other.example'}),403)
for (const bad of [{amount:250},{browser:'private'},{session:123},{time:null},{event:'$identify'}]) {
  assert.equal(await call({...body,...bad}),400)
}
assert.equal(outgoing.length,0)
for(const event of events)assert.equal(await call({...body,event}),204)
const first=outgoing[0]
assert.equal(first.url,'https://us.i.posthog.com/i/v0/e/')
assert.deepEqual(first.options.headers,{'Content-Type':'application/json'})
assert.deepEqual(JSON.parse(first.options.body).properties,{$session_id:body.session,$geoip_disable:true,$process_person_profile:false})
assert.doesNotMatch(JSON.stringify(outgoing),/192\.0\.2\.5|private memo|amount/)
globalThis.fetch=async()=>{throw Error()}
assert.equal(await call(),502)
console.log('PASS opt-in, session continuity, repeat visits, expiry, local saves, privacy and all '+events.length+' event types')
