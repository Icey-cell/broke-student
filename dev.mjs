import {DatabaseSync} from 'node:sqlite'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import app from './dist/server/index.js'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_accounts.sql','utf8'))
const DB={prepare(sql){return {bind(...args){const q=db.prepare(sql);return {first:()=>q.get(...args),run:()=>({meta:q.run(...args)})}}}}}
const port=process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:process.env.PORT||5173
createServer(async(req,res)=>{
 let body=''
 for await(const buf of req)body+=buf
 const origin=req.headers.origin||'http://'+req.headers.host
 const r=await app.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers,body:body||undefined}),{DB})
 res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))
}).listen(+port,'0.0.0.0')
