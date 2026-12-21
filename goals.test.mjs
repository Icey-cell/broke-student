import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import app from './dist/server/index.js'
const html=readFileSync('index.html','utf8')
assert.equal(await (await app.fetch(new Request('https://example.org/index.html'),{})).text(),html)
const g={id:'a',target:5000,name:'Laptop'}
const old={goalId:'a',cat:'Savings',wallet:'Cash',amount:2000,date:'2026-06-10',inc:false}
const state={items:[old,{...old,cat:'Food',amount:100}],goals:[g],startingBalances:[{wallet:'Cash',month:'2026-01',amount:10000}]}
const fields={},warnings=[]
const ctx={state,crypto,document:{createElement:()=>({})},$:k=>fields[k],wallet:x=>x.wallet,
 today:()=> '2026-06-10',sum:a=>a.reduce((s,x)=>s+x.amount,0),fmt:String,esc:String,
 displayPanel(){},save(){},alert:m=>warnings.push(m),confirm:()=>true,options:()=>'',wallets:()=>['Cash','Bank'],walletFilter:'',shortDate:String}
vm.runInNewContext(html.match(/const net=.*$/m)[0]+'\n'+html.slice(html.indexOf('function isReserve('),html.indexOf('function recap(')),ctx)
const before=JSON.stringify(state)
assert.equal(ctx.goalProgress(g).saved,2000)
assert.equal(ctx.freeIn('Cash'),7900)
assert.equal(ctx.freeIn('Bank'),0)
assert.match(ctx.goalProgress(g).estimate,/Estimate available/)
assert.equal(JSON.stringify(state),before)
Object.assign(fields,{goalFormEl:{},goalWallet:{after(){},nextElementSibling:{}},goalSaved:{value:'31'}})
ctx.goalForm(0,true)
const submit=()=>fields.goalFormEl.onsubmit({preventDefault(){}})
submit()
assert.equal(warnings.length,1)
fields.goalWallet.value='Bank'
fields.goalSaved.value='30'
submit()
assert.equal(warnings.length,2)
assert.equal(JSON.stringify(state),before)
fields.goalWallet.value='Cash'
submit()
assert.equal(ctx.goalProgress(g).left,0)
assert.equal(ctx.freeIn('Cash'),4900)
Object.assign(fields,{withdrawForm:{},returnWallet:{value:0},releaseAmount:{value:'51'}})
ctx.withdrawGoal(0)
const withdraw=()=>fields.withdrawForm.onsubmit({preventDefault(){}})
withdraw()
assert.equal(warnings.length,3)
fields.releaseAmount.value='5'
withdraw()
assert.equal(ctx.freeIn('Cash'),5400)
assert.equal(ctx.goalProgress(g).saved,4500)
Object.assign(fields,{goalWallet:null,goalSaved:null,removeGoal:{},goalTarget:{value:'40'},goalName:{value:'Laptop'}})
ctx.goalForm(0)
submit()
assert.equal(g.target,5000)
fields.removeGoal.onclick()
assert.equal(ctx.freeIn('Cash'),9900)
assert.ok(ctx.held(state.items)===0)
assert.equal(state.items.filter(x=>!ctx.isReserve(x)).length,1)
assert.equal(state.goals.length,0)
console.log('Goal checks passed')
