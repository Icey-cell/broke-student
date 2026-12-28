import {createHash} from 'node:crypto'
import postgres from 'postgres'
import app from '../dist/server/index.js'
import {database} from '../database.js'
// Supabase Root 2021 CA, valid through April 2031
// https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
const supabaseCA="-----BEGIN CERTIFICATE-----\nMIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL\nBQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l\ndyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh\nc2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow\nazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD\nYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug\nUm9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW\nQyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q\nDmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2\nGtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi\ncvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4\nO4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt\nNaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX\nuXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt\naUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU\ntVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b\nVW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6\njB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx\nCea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2\nCMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P\no/bKiIz+Fq8=\n-----END CERTIFICATE-----\n"
function connect(value){
 const settings={max:1,prepare:false,ssl:'verify-full',idle_timeout:20,connect_timeout:8}
 const url=value.trim().replace(/^DATABASE_URL\s*=\s*/,'').replace(/^(['"])(.*)\1$/,'$2')
 const match=url.match(/^postgres(?:ql)?:\/\/(postgres\.[a-z0-9]+):(.+)@([a-z0-9.-]+\.pooler\.supabase\.com):(6543|5432)\/postgres(?:\?.*)?$/i)
 if(!match)return postgres(url,settings)
 const [,username,raw,host,port]=match
 let password=raw
 try{password=decodeURIComponent(raw)}catch{}
 return postgres({...settings,ssl:{ca:supabaseCA,rejectUnauthorized:true,servername:host},username,password,host,port:Number(port),database:'postgres'})
}
// Shared across function instances. Store only short-lived hashes and counters.
async function reserveAttempt(sql,id,ip,action){
 const now=Math.floor(Date.now()/300000)
 const digest=value=>createHash('sha256').update(now+':'+value).digest('hex')
 const kind=['recover','reset'].includes(action)?'recovery':'session'
 const who=digest(kind+':'+id),source=digest('source:'+ip)
 const counters=await sql`WITH expired AS (
  DELETE FROM broke_student.attempts WHERE bucket < ${now-1}
 )
 INSERT INTO broke_student.attempts AS t (scope,bucket,attempts)
 VALUES (${who},${now},1),(${source},${now},1)
 ON CONFLICT (scope) DO UPDATE SET attempts=t.attempts+1
 RETURNING scope,attempts`
 const allowed=counters.every(row=>row.attempts<=(row.scope===who?12:60))
 // Return slots on success. Do not penalize other accounts on a shared network.
 async function release(){
  await sql`UPDATE broke_student.attempts SET attempts=greatest(0,attempts-1)
   WHERE scope IN (${who},${source})`
 }
 return {allowed,release}
}
let sql,ready
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const origin='https://'+req.headers.host
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return res.status(403).json({})
 if(!process.env.DATABASE_URL)return res.status(503).json({error:'Service temporarily unavailable'})
 try{
   const body=typeof req.body==='string'?req.body:JSON.stringify(req.body)
   if(Buffer.byteLength(body)>1500000)return res.status(413).json({})
   const {id,action,secret}=JSON.parse(body)||{}
   if(action!=='check'&&(!['create','login','recover','reset','rotate','enroll','save'].includes(action)||
     ![id,secret].every(s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s))))return res.status(400).json({})
   const creating=action==='create'
   if(creating){
     const bytes=new TextEncoder().encode(req.headers['x-setup']||'')
     const digest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex')
     if(digest!=='094c54bff7f795568a257d75872bc2ff415dc1c12cbce4d4cb7f9a9816295d05')return res.status(403).json({})
   }
   sql??=connect(process.env.DATABASE_URL)
   ready??=database((query,values=[])=>sql.unsafe(query,values)).catch(e=>{ready=null;throw e})
   if(action==='check'){
     await ready
     await sql`select 1`
     return res.status(200).json({status:'connected'})
   }
   const run=DB=>app.fetch(new Request(origin+'/vault',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body}),{DB})
   const db=await ready
   let attempt
   if(!creating){
     attempt=await reserveAttempt(sql,id,req.headers['x-real-ip']||req.socket?.remoteAddress||'unknown',action)
     if(!attempt.allowed){
       res.setHeader('Retry-After','300')
       return res.status(429).json({})
     }
   }
   const result=creating?await sql.begin(async tx=>{
     await tx`select pg_advisory_xact_lock(8127391)`
     const rows=await tx`select 1 from broke_student.vaults limit 1`
     if(rows.length)return Response.json({},{status:409})
     const scoped=await database((q,v=[])=>tx.unsafe(q,v))
     return run(scoped)
   }):await run(db)
   if(attempt&&result.status!==401)await attempt.release().catch(()=>{})
   res.status(result.status).json(await result.json())
 }catch(e){
   const category = /password authentication|invalid password/i.test(e.message)?'credentials':
     /tenant or user not found/i.test(e.message)?'pooler':
     /certificate|self.signed/i.test(e.message)?'certificate':
     ['ERR_INVALID_URL','ENOTFOUND','ETIMEDOUT','CONNECT_TIMEOUT','28P01','42501','ECONNREFUSED'].includes(e.code)?e.code:
     e instanceof URIError?'encoding':'setup'
   console.error('Vault setup failed',category)
   res.status(503).json({error:'Service temporarily unavailable'})
 }
}

