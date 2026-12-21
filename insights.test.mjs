import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const html=readFileSync('index.html','utf8')
const ctx={sum:a=>a.reduce((s,x)=>s+x.amount,0),iso:d=>new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
vm.runInNewContext(html.slice(html.indexOf('function spending('),html.indexOf('function forecast('))+html.slice(html.indexOf('function spendingSummary('),html.indexOf('function insights(')),ctx)
const row=(date,amount,cat='Food',inc=false)=>({date,amount,cat,inc})
const a=ctx.spendingSummary([row('2024-02-29',100),row('2024-03-29',300),row('2024-03-29',50,'Taxi'),row('2024-03-30',90),row('2024-03-31',800),row('2024-03-20',1000,'Income',true)],'2024-03','2024-03-30')
assert.deepEqual([a.days,a.matched,a.total,a.base,a.value,...a.peak,...a.driver],[30,29,440,100,350,'2024-03-29',350,'Food',200])
const b=ctx.spendingSummary([row('2025-12-01',150),row('2025-12-02',300)],'2026-01','2026-01-01')
assert.deepEqual([b.total,b.base,b.groups.length],[0,150,0])
console.log('Spending comparisons passed')
