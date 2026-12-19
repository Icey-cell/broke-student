import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source=readFileSync('index.html','utf8')
const post=vm.runInNewContext(source.slice(source.indexOf('function nextMonthlyDate'),source.indexOf('function checkMonthly'))+';postMonthly',{iso:d=>new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)})
const rows=[{date:'2026-12-08',inc:true,amount:400000,cat:'Allowance',wallet:'UPI',schedule:{day:8,next:'2027-01-08'}}]
assert.equal(post(rows,'2027-01-07'),0)
assert.equal(post(rows,'2027-01-08'),1)
assert.equal(post(rows,'2027-01-08'),0)
assert.equal(post(rows,'2027-03-10'),2)
assert.equal(rows[0].schedule.next,'2027-04-08')
assert.ok(rows.every(x=>x.inc&&x.amount===400000&&x.wallet==='UPI'&&x.cat==='Allowance'))
delete rows[0].schedule
assert.equal(post(rows,'2027-05-08'),0)
const cost=[{date:'2028-01-31',inc:false,amount:100,schedule:{day:31,next:'2028-02-29'}}]
assert.equal(post(cost,'2028-04-30'),3)
assert.deepEqual(cost.map(x=>x.date),['2028-04-30','2028-03-31','2028-02-29','2028-01-31'])
