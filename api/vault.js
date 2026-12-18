import postgres from 'postgres'
import app from '../dist/server/index.js'
import {database} from '../database.js'
let sql,ready
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const origin='https://'+req.headers.host
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return res.status(403).json({})
 if(!process.env.DATABASE_URL)return res.status(503).json({error:'Database setup pending'})
 try{
   const body=typeof req.body==='string'?req.body:JSON.stringify(req.body)
   if(Buffer.byteLength(body)>1500000)return res.status(413).json({})
   if(JSON.parse(body).action==='create'&&process.env.ALLOW_SIGNUP!=='yes')return res.status(403).json({})
   sql??=postgres(process.env.DATABASE_URL,{max:1,prepare:false,ssl:'verify-full',idle_timeout:20,connect_timeout:8})
   ready??=database((query,values=[])=>sql.unsafe(query,values)).catch(e=>{ready=null;throw e})
   const result=await app.fetch(new Request(origin+'/vault',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body}),{DB:await ready})
   res.status(result.status).json(await result.json())
 }catch{res.status(503).json({})}
}
