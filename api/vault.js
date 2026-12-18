import postgres from 'postgres'
import app from '../dist/server/index.js'
import {database} from '../database.js'
function connect(value){
 const settings={max:1,prepare:false,ssl:'verify-full',idle_timeout:20,connect_timeout:8}
 const url=value.trim().replace(/^DATABASE_URL\s*=\s*/,'').replace(/^(['"])(.*)\1$/,'$2')
 const match=url.match(/^postgres(?:ql)?:\/\/(postgres\.[a-z0-9]+):(.+)@([a-z0-9.-]+\.pooler\.supabase\.com):(6543|5432)\/postgres(?:\?.*)?$/i)
 if(!match)return postgres(url,settings)
 const [,username,raw,host,port]=match
 let password=raw
 try{password=decodeURIComponent(raw)}catch{}
 return postgres({...settings,username,password,host,port:Number(port),database:'postgres'})
}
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
   sql??=connect(process.env.DATABASE_URL)
   ready??=database((query,values=[])=>sql.unsafe(query,values)).catch(e=>{ready=null;throw e})
   if(JSON.parse(body).action==='check'){
     await ready
     await sql`select 1`
     return res.status(200).json({status:'connected'})
   }
   const result=await app.fetch(new Request(origin+'/vault',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body}),{DB:await ready})
   res.status(result.status).json(await result.json())
 }catch(e){
   const category = /password authentication|invalid password/i.test(e.message)?'credentials':
     /tenant or user not found/i.test(e.message)?'pooler':
     /certificate|self.signed/i.test(e.message)?'certificate':
     ['ERR_INVALID_URL','ENOTFOUND','ETIMEDOUT','CONNECT_TIMEOUT','28P01','42501','ECONNREFUSED'].includes(e.code)?e.code:
     e instanceof URIError?'encoding':'setup'
   console.error('Vault setup failed',category)
   res.status(503).json({error:category})
 }
}
