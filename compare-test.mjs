import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const source=readFileSync(new URL('tools.js',import.meta.url),'utf8')
const {expenseSeries,expenseChange}=vm.runInNewContext(
 source.slice(source.indexOf('function expenseSeries('),source.indexOf('function insights('))+
 '({expenseSeries,expenseChange})'
)
const rows=[
 {date:'2024-02-01',amount:2025,cat:'Food'},
 {date:'2024-02-17',amount:2975,cat:'Food'},
 {date:'2024-02-29',amount:5000,cat:'Rent'},
 {date:'2024-02-24',amount:95000,cat:'Pay',inc:true},
 {date:'2025-02-23',amount:40000,cat:'Bills'},
 {date:'2025-03-11',amount:50000,cat:'Pay',inc:true}
]
const first=expenseSeries(rows,'2024-02',31)
const second=expenseSeries(rows,'2025-02',31)
assert.equal(first.days,29)
assert.equal(second.days,28)
assert.equal(first.total,10000)
assert.equal(first.cats.get('Food'),5000)
assert.equal(first.cumulative[16],2025)
assert.equal(first.cumulative[17],5000)
assert.equal(expenseSeries(rows,'2024-02',18).total,5000)
assert.equal(expenseChange(first.total,second.total),'300% more')
assert.equal(expenseChange(second.total,first.total),'75% less')
assert.equal(expenseChange(0,500),'New')
assert.equal(expenseChange(100,0),'100% less')
assert.equal(expenseChange(0,0),'Unchanged')
assert.equal(expenseSeries(rows,'2025-03',31).total,0)
assert.equal(expenseSeries(rows,'2025-03',31).records,1)
assert.equal(expenseSeries(rows,'2025-04',31).records,0)
console.log('Month comparison checks passed')
