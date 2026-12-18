import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import vm from 'node:vm'

// Exercise the same client parser without a browser or access to saved records.
const src=readFileSync(new URL('extras.js',import.meta.url),'utf8')
const parser=vm.runInNewContext(
 src.slice(src.indexOf('const scanCategories='),src.indexOf('// Only consume image'))+
 src.slice(src.indexOf('function readDate('),src.indexOf('function reviewPhoto('))+
 '\nparseLines',
 {period:'2027-01',catsAll:()=>[],unique:a=>[...new Set(a)],state:{items:[]}}
)
const data=`Payment History
December 2026
Total Spent ₹1,234.56
Campus Kitchens - Rs 94.20
Private Limited
12 Dec, 11:08 PM
Food
Campus Kitchens - Rs 200
Private Limited
12 Dec, 10:41 PM
Food
Friend + ₹95
12 Dec, 10:41 PM
Money Received
Bank ₹20
12 Dec, 1:03 PM
Money Received
Friend - ₹75
11 Dec, 8:34 PM
Money Transfer
Monthly total ₹650`
const rows=parser(data,false)
assert.deepEqual(Array.from(rows,r=>[r.note,r.amount,r.date,r.cat,r.inc]),[
 ['Campus Kitchens Private Limited',94.2,'2026-12-12','Food',false],
 ['Campus Kitchens Private Limited',200,'2026-12-12','Food',false],
 ['Friend',95,'2026-12-12','Money Received',true],
 ['Bank',20,'2026-12-12','Money Received',true],
 ['Friend',75,'2026-12-11','Money Transfer',false]
])
const unclear=parser('Business - Rs 55\nServices LLP\nJec, 10:41 PM\nShopping\nSam + ₹30\n15 Dec 2026\nMoney Received',false)
assert.equal(unclear[0].date,undefined)
assert.equal(unclear[0].note,'Business Services LLP')
assert.equal(unclear[1].date,'2026-12-15')
assert.equal(unclear[1].inc,true)
assert.equal(parser('Corner Mart\nGrand Total ₹90',true)[0].cat,'Groceries')
assert.equal(parser('Received from Sam ₹500',false)[0].inc,true)

const receipt=`Tax Invoice
Restaurant services
Transaction ID 123456789012
Transaction Date 17/11/2026 17:34:53
Order 224800
1 Burger 139.00
Sub-Total 213.00
CGST@2.5% 5.33
SGST @2.5% 5.33
Take-Out Total 223.66
UPI 228.66
TOTAL INCLUDES GST OF 10.66`
const [bill]=parser(receipt,true)
assert.deepEqual([bill.amount,bill.date,bill.inc,bill.cat,bill.confirmed],[223.66,'2026-11-17',false,'Food',true])
assert.equal(parser(receipt.replace('Take-Out Total 223.66','Take-Out Total 223660').replace('UPI 228.66','UPI 223.66'),true)[0].amount,223.66)
assert.equal(parser(receipt.replace(/Take-Out.*\nUPI.*/,'INV 221234'),true).length,0)
assert.equal(parser('Tax Invoice\nTotal 223660',true).length,0)
const [cash]=parser('Corner Mart\nGrand Total 140.00\nCash 200.00\nChange 60',true)
assert.equal(cash.amount,140)
assert.equal(cash.check,true)
assert.equal(parser('Coffee Shop\nNet Payable\n₹125.00\nUPI 125',true)[0].confirmed,true)

const bank=parser(`Available Balance ₹2,20,000
17/11/2026 UPI/DR/123456789012/Corner Mart 223.66 Dr
16/11/2026 UPI/CR/123456789013/Neha 1,200.00 Cr`,false)
assert.deepEqual(Array.from(bank,r=>[r.note,r.inc,r.amount,r.date]),[
 ['Corner Mart',false,223.66,'2026-11-17'],['Neha',true,1200,'2026-11-16']])
const payments=parser('17 Nov 2026\nPaid to Corner Mart ₹223.66\nReceived from Neha ₹1,200\nPaid to Cafe ₹85\nFailed\nUPI transaction ID: 987654321012',false)
assert.deepEqual(Array.from(payments,r=>[r.note,r.inc,r.amount]),[['Corner Mart',false,223.66],['Neha',true,1200]])
assert.equal(parser('Pending\nPaid to Cafe ₹85',false).length,0)
assert.equal(parser('Payment successful\n₹223.66\nPaid to Campus Cafe\n17 Nov 2026',false)[0].cat,'Food')
const [credit]=parser('17 Nov 2026\nNina +i ₹150',false)
assert.deepEqual([credit.inc,credit.note,credit.amount],[true,'Nina',150])
console.log('Scanner parsing checks passed')
