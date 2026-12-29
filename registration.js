import {createHash} from 'node:crypto'

// No address, email token or provider session is persisted by the app server.
export function registrationEmail({id,verification}){
 const email=verification?.email
 if(typeof email!=='string'||email.length>254||email!==email.trim().toLowerCase()||
    !/^[a-z0-9.!#$%&'*+/=?^_{|}~-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email))return null
 return id===createHash('sha256').update('brokestudent-v1/'+email).digest('hex')?email:null
}
export async function registration(body,config,request=fetch){
 const email=registrationEmail(body)
 const sending=body.action==='sendCode', token=body.verification?.code
 if(!email||(!sending&&(body.action!=='create'||!body.backup||typeof token!=='string'||!/^\d{6,10}$/.test(token))))return 400
 const {REGISTRATION_ENABLED:enabled,SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:key}=config
 if(enabled!=='true'||!key||!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))return 503
 const root=url.replace(/\/$/,'')+'/auth/v1/'
 const send=(path,payload,access)=>request(root+path,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{apikey:key,'Content-Type':'application/json',...(access?{Authorization:'Bearer '+access}:{})},
  body:JSON.stringify(payload)
 })
 const response=await (sending?send('otp',{email,create_user:true}):send('verify',{email,token,type:'email'}))
 if(response.status===429)return 429
 if(!response.ok)return response.status>=500?503:403
 if(sending)return 200
 const {user,access_token}=await response.json()
 if(access_token)await send('logout?scope=local',{},access_token).catch(()=>{})
 return user?.email_confirmed_at&&user.email?.toLowerCase()===email?200:403
}
