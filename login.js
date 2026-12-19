let account=null,creating=false,pending=false,failed=false
const gateEl=$('gate'),encoder=new TextEncoder(),hex=buf=>[...new Uint8Array(buf)].map(n=>n.toString(16).padStart(2,'0')).join('')
async function accountId(name){
 return hex(await crypto.subtle.digest('SHA-256',encoder.encode('brokestudent-v1/'+name)))
}
function recordCipher(bytes){
 return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt'])
}
async function recoveryAccess(name,code){
 const raw=code.replace(/[-\s]/g,'').toLowerCase()
 if(!/^[0-9a-f]{32}$/.test(raw))throw Error('Enter the full 32-character recovery key.')
 const id=await accountId(name)
 const key=await crypto.subtle.importKey('raw',encoder.encode(raw),'HKDF',false,['deriveBits'])
 const bits=await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:encoder.encode(id),info:encoder.encode('brokestudent-recovery-v1')},key,512)
 return {id,secret:hex(bits.slice(0,32)),cipher:await recordCipher(bits.slice(32))}
}
async function recoverRecords(name,code){
 const access=await recoveryAccess(name,code)
 const stored=await vault(access,'recover')
 const raw=await unpack(access.cipher,stored.wrapped)
 const cipher=await recordCipher(Uint8Array.from(raw.match(/../g),pair=>parseInt(pair,16)))
 return {access:{...access,rev:stored.revision},records:await unpack(cipher,stored.data)}
}
async function derive(name,password,kit){
 const id=await accountId(name)
 const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits'])
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(id),iterations:600000},material,512)
 const cipher=await recordCipher(bits.slice(32))
 if(kit){
  // Only the verifier and authenticated ciphertext go to the server.
  kit.code=hex(crypto.getRandomValues(new Uint8Array(16))).toUpperCase().match(/..../g).join('-')
  const access=await recoveryAccess(name,kit.code)
  kit.backup={
   proof:hex(await crypto.subtle.digest('SHA-256',encoder.encode(access.secret))),
   wrapped:await pack(access.cipher,JSON.stringify(hex(bits.slice(32))))
  }
 }
 return {id,secret:hex(bits.slice(0,32)),cipher}
}
async function pack(cipher,plain){
 const iv=crypto.getRandomValues(new Uint8Array(12))
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},cipher,encoder.encode(plain))
 const bytes=new Uint8Array(12+ciphertext.byteLength);bytes.set(iv);bytes.set(new Uint8Array(ciphertext),12)
 let str=''
 for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return btoa(str)
}
async function unpack(cipher,data){
 const bytes=Uint8Array.from(atob(data),x=>x.charCodeAt(0))
 return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},cipher,bytes.slice(12))))
}
async function vault(a,action,data,nextSecret,backup){
 const r=await fetch('/vault',{signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(15000):undefined,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:a.id,secret:a.secret,action,data,nextSecret,backup,rev:a.rev})})
 if(r.status===401&&['recover','reset'].includes(action))throw Error('Check your username and recovery key. Use the most recent key.')
 if(r.status===409&&action==='reset')throw Error('Choose a different password and check that your recovery key is still current.')
 if(!r.ok)throw Object.assign(Error(r.status===409?(action==='create'?'Username taken. Try another.':'Another device saved changes. Export your edits before reloading.'):r.status===401?'Incorrect username or password.':r.status===413?'Account size limit reached.':'Connection failed. Try again.'),{status:r.status})
 return r.json()
}
function save(){
 if(!account){try{localStorage.setItem(key,JSON.stringify(state))}catch{alert('Guest storage unavailable. Export before leaving.')}}
 else syncNow()
 box.close();render()
}
// Cache only encrypted account data. Session keys remain in the existing device store.
let dirty=false,uploading=false,localVersion,conflict=null,writeChain=Promise.resolve(),writing=0
const cacheKey=a=>'bs-offline:'+a.id
const cached=a=>JSON.parse(localStorage.getItem(cacheKey(a))||'null')
function checkpoint(a,data,queued){
 const current=cached(a)
 if(current?.version!==localVersion)throw Error('Another tab saved changes. Export edits before reloading.')
 const version=crypto.randomUUID()
 localStorage.setItem(cacheKey(a),JSON.stringify({data,queued,version,rev:a.rev,hasRecovery:a.hasRecovery}))
 localVersion=version
}
function statusLine(){
 const s=$('sync')
 s.textContent=failed?'Unable to save on this device. Export before leaving.':!account?'Guest · Saved in this browser':writing?'Saving…':conflict?'Sync needs review':dirty?(uploading?'Syncing…':'Saved on device · Waiting to sync'):navigator.onLine?'Saved to account':'Offline · Saved on device'
 $('resolveSync').hidden=!conflict
}
const resolveSync=document.createElement('button')
resolveSync.id='resolveSync';resolveSync.className='text';resolveSync.textContent='Review changes';resolveSync.hidden=true
$('sync').after(resolveSync)
function syncNow(){
 const snapshot=JSON.stringify(state),a=account
 writing++;dirty=true;statusLine()
 writeChain=writeChain.then(async()=>{
  const data=await pack(a.cipher,snapshot)
  checkpoint(a,data,true)
  failed=false
 }).catch(e=>{failed=true;alert('Could not save locally. '+e.message)}).finally(()=>{
  writing--;statusLine();flushQueue()
 })
}
async function flushQueue(){
 if(!account||pending||failed||uploading||writing||!dirty||conflict||!navigator.onLine)return
 uploading=true;statusLine()
 const a=account
 try{
  const local=cached(a)
  if(local.version!==localVersion)throw Error('Another tab is active.')
  let result
  try{result=await vault(a,'save',local.data)}
  catch(e){
   if(e.status===401){conflict={locked:true};return}
   if(e.status!==409)throw e
   const remote=await vault(a,'login')
   // A lost response can leave a committed write marked as pending.
   if(remote.data!==local.data){
    conflict=remote
    if(!panel.open&&!box.open)resolveSync.onclick()
    return
   }
   result=remote
  }
  a.rev=result.revision
  const latest=cached(a)
  if(latest.version!==localVersion)return
  dirty=!!writing||latest.version!==local.version
  checkpoint(a,latest.data,dirty)
  if(dirty)setTimeout(flushQueue,0)
 }catch(e){
  if(e.status===413){failed=true;alert(e.message)}
 }finally{uploading=false;statusLine()}
}
resolveSync.onclick=()=>{
 if(!conflict)return
 displayPanel('Review changes','<p>'+(conflict.locked?'Your login has changed. Export your local records before signing in again.':'Another device saved a different version. Choose which complete set of records to keep. You can download a backup first.')+'</p><button class=primary id=offlineBackup>Download local backup</button>'+(conflict.locked?'':'<button class=primary id=keepLocal>Keep this device’s records</button>')+'<button class=primary id=keepRemote>Use account records</button>')
 $('offlineBackup').onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(state)],{type:'application/json'}))
  link.download='Broke-Student-private-backup.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
 }
 if(!conflict.locked)$('keepLocal').onclick=()=>{
  if(writing||!confirm('Replace account records with this device’s records?'))return
  account.rev=conflict.revision
  checkpoint(account,cached(account).data,true)
  conflict=null;panel.close();flushQueue();statusLine()
 }
 $('keepRemote').onclick=()=>{
  if(writing||!navigator.onLine||!confirm('Discard unsynced changes on this device and reload?'))return
  if(cached(account)?.version!==localVersion)return location.reload()
  localStorage.removeItem(cacheKey(account));location.reload()
 }
}
async function openRecords(a,remote){
 const local=cached(a)
 localVersion=local?.version
 const useLocal=local?.queued||!remote||local?.rev>remote.revision
 const source=useLocal?local:remote
 if(!source)throw Error('Open your account online once to enable offline access.')
 let records
 try{records=await unpack(a.cipher,source.data)}catch(e){
  if(!remote||!local?.queued)throw e
  if(!confirm('This device has unsynced changes encrypted with an older password. Discard these local changes and use account records?'))throw Error('Local changes kept. Sign in on the original device to export them.')
  records=await unpack(a.cipher,remote.data)
  Object.assign(a,{rev:remote.revision,hasRecovery:remote.hasRecovery})
  checkpoint(a,remote.data,false)
  return records
 }
 a.rev=source.rev??source.revision
 a.hasRecovery=source.hasRecovery
 dirty=!!source.queued
 if(!useLocal&&local?.rev!==remote.revision)checkpoint(a,remote.data,false)
 return records
}
async function reconnect(){
 statusLine()
 if(dirty)return flushQueue()
 const a=account
 if(!a||pending||failed||gateEl.open)return
 try{
  const remote=await vault(a,'login')
  if(remote.revision<=a.rev)return
  const records=await unpack(a.cipher,remote.data)
  if(account!==a||dirty||pending||failed||panel.open||box.open||remote.revision<=a.rev)return
  const updated={...a,rev:remote.revision,hasRecovery:remote.hasRecovery}
  checkpoint(updated,remote.data,false)
  account=updated;state=records;render();statusLine();checkMonthly()
 }catch(e){
  if(e.status===401&&!dirty&&a===account)location.reload()
 }
}
window.addEventListener('online',()=>setTimeout(()=>{if(navigator.onLine)reconnect()},450))
window.addEventListener('offline',statusLine)
window.addEventListener('pageshow',()=>setTimeout(flushQueue,450))
document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(flushQueue,450)})
setInterval(flushQueue,20000)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/offline-sw.js',{updateViaCache:'none'}).catch(()=>{$('sync').after('Offline launch unavailable. Reload online to try again.')})
window.addEventListener('beforeunload',e=>{if(pending||failed||writing){e.preventDefault();e.returnValue=true}})
function changeMode(){
 $('forgot').hidden=creating
 $('heading').textContent=creating?'Create an account':'Welcome back'
 $('submitLogin').textContent=creating?'Create account':'Log in'
 $('mode').textContent=creating?'Already registered? Log in':'Create an account'
 $('notice').textContent=creating?'Use a unique password of 12+ characters. Your records are encrypted. Save the recovery key shown after signup.':'Use your Broke Student username and password on any device.'
 $('pass').autocomplete=creating?'new-password':'current-password'
 $('problem').textContent=''
}
function enterApp(){
 gateEl.close();$('pass').value='';firstPaint=true;render();checkMonthly()
 recoveryButton.style.display=account?'flex':'none'
 recoveryButton.querySelector('span').textContent=account?.hasRecovery?'Recovery key':'Set up recovery key'
 resetButton.style.display=account?'flex':'none'
 $('profileName').textContent=account?account.name:'Guest'
 $('account').classList.toggle('logout',!!account)
 $('account').innerHTML=account?menuIcon('exit')+'Log out':menuIcon('profile')+'Log in or sign up'+menuIcon('chevron')
 statusLine();setTimeout(flushQueue,450)
}
$('loginForm').onsubmit=async e=>{
 e.preventDefault()
 gateEl.inert=true;$('problem').textContent=creating?'Creating account…':'Unlocking…'
 try{
 if(!navigator.onLine)throw Error('Connect to the internet to log in or create an account.')
 const name=$('userName').value.toLowerCase()
 const kit=creating?{}:undefined
 const a=await derive(name,$('pass').value,kit)
 let next={currency:'INR',items:[],limits:{}}
 if(creating&&localStorage.getItem(key)&&confirm('Copy the guest records on this browser into your new account? Cancel starts an empty account.'))next=JSON.parse(localStorage.getItem(key))
 const initial=creating?await pack(a.cipher,JSON.stringify(next)):undefined
 const result=await vault(a,creating?'create':'login',initial,undefined,kit?.backup)
 if(creating)Object.assign(result,{data:initial,hasRecovery:true})
 next=await openRecords(a,result)
 account={...a,name}
 try{await remember(account)}catch{alert('This browser could not remember your login. You can still use this session.')}
 state=next;enterApp()
 if(kit)showRecoveryKey(name,kit.code,'Account created.')
 }catch(e){$('problem').textContent=e.message}
 finally{gateEl.inert=false}
}
const modeKey='bs-access-v1'
function deviceSession(value){
 return new Promise((resolve,reject)=>{
 const request=indexedDB.open('bs-private',1)
 request.onupgradeneeded=()=>request.result.createObjectStore('sessions')
 request.onerror=()=>reject(request.error)
 request.onsuccess=()=>{
 const db=request.result
 const tx=db.transaction('sessions',value===undefined?'readonly':'readwrite')
 const store=tx.objectStore('sessions')
 const op=value===undefined?store.get('active'):value===null?store.delete('active'):store.put(value,'active')
 tx.oncomplete=()=>{db.close();resolve(op.result)}
 tx.onabort=()=>{db.close();reject(tx.error)}
 }
 })
}
async function remember(a){
 localStorage.setItem(modeKey,'prompt')
 if(!$('stay').checked){await deviceSession(null).catch(()=>{});return}
 const wrap=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
 const until=Date.now()+30*86400000
 const proof=await pack(wrap,JSON.stringify({id:a.id,secret:a.secret,name:a.name,until}))
 await deviceSession({wrap,proof,cipher:a.cipher})
 localStorage.setItem(modeKey,'member')
}
function guestAccess(){
 localStorage.setItem(modeKey,'guest')
 state=JSON.parse(localStorage.getItem(key)||'null')||{currency:'INR',items:[],limits:{}}
 account=null
 enterApp()
}
function promptLogin(){
 creating=false;changeMode()
 if(!gateEl.open)gateEl.showModal()
}
async function resume(){
 const choice=localStorage.getItem(modeKey)
 if(choice==='guest'||(!choice&&localStorage.getItem(key)))return guestAccess()
 if(choice!=='member')return promptLogin()
 gateEl.querySelector('form').hidden=true
 $('heading').textContent='Opening your account…'
 $('guest').hidden=$('mode').hidden=true
 gateEl.showModal()
 try{
 const saved=await deviceSession()
 if(!saved)throw Error('Log in to continue.')
 const a=await unpack(saved.wrap,saved.proof)
 if(a.until<=Date.now()){await deviceSession(null);throw Error('Your session expired. Log in again.')}
 a.cipher=saved.cipher
 let result
 if(navigator.onLine){
  try{result=await vault(a,'login')}catch(e){if(e.status||!cached(a))throw e}
 }
 const data=await openRecords(a,result)
 if(localStorage.getItem(modeKey)!=='member')return location.reload()
 state=data;account=a
 enterApp()
 }catch(e){promptLogin();$('problem').textContent=e.message}
 finally{gateEl.querySelector('form').hidden=false;$('guest').hidden=$('mode').hidden=false}
}
gateEl.oncancel=e=>e.preventDefault()
$('mode').onclick=()=>{creating=!creating;changeMode()}
$('guest').onclick=guestAccess
$('account').onclick=async()=>{
 if(!account){$('settingsDialog').close();return promptLogin()}
 if(pending||failed||dirty||uploading)return alert('Save or export your changes before logging out.')
 if(!cached(account)?.queued)localStorage.removeItem(cacheKey(account))
 localStorage.setItem(modeKey,'prompt')
 await deviceSession(null).catch(()=>{})
 location.reload()
}
$('gate').querySelector('.lockup').prepend(document.querySelector('aside svg').cloneNode(true))
const resetButton=document.createElement('button')
resetButton.innerHTML=menuIcon('lock')+'Change password'+menuIcon('chevron')
resetButton.id='changePassword'
resetButton.style.display='none'
$('account').before(resetButton)
const recoveryButton=document.createElement('button')
recoveryButton.id='recoveryButton'
recoveryButton.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 10a6 6 0 1 1 4 4l-3 3H8v3H5v2H2v-4Z"/><circle cx="16" cy="8" r="1"/></svg><span>Recovery key</span>'+menuIcon('chevron')
recoveryButton.style.display='none'
resetButton.after(recoveryButton)
panel.addEventListener('close',()=>{
 if(!panel.open&&panel.querySelector('.accessForm'))panel.replaceChildren()
})
function showRecoveryKey(name,code,message){
 displayPanel('Save your recovery key',`<div class="accessForm">
 <p id=keyMessage></p>
 <div class=keyBlock><small id=keyOwner></small><code id=keyCode></code></div>
 <div class=keyActions><button id=copyKey>Copy key</button><button id=downloadKey>Download</button></div>
 <p role=status id=keyStatus></p>
 <p>Save this key in a password manager or somewhere private. Anyone with your username and key can reset your password. You’ll only see this key once.</p>
 <label class=keyCheck><input type=checkbox id=savedKey>I’ve saved my recovery key</label>
 <button id=keyDone class=primary disabled>Done</button></div>`)
 $('keyMessage').textContent=message
 $('keyOwner').textContent='Username · '+name
 $('keyCode').textContent=code.slice(0,19)+'\n'+code.slice(20)
 $('copyKey').onclick=async()=>{
  const status=$('keyStatus')
  try{await navigator.clipboard.writeText(code);status.textContent='Key copied.'}
  catch{status.textContent='Select the key above to copy it, or download it.'}
 }
 $('downloadKey').onclick=()=>{
  const link=document.createElement('a')
  const text=['Broke Student','Username: '+name,'Recovery key: '+code,'','Keep this file private. Use Forgot password? on the login screen.','A new key replaces this one after a reset or password change.'].join('\n')
  const url=URL.createObjectURL(new Blob([text],{type:'text/plain'}))
  link.href=url;link.download='Broke-Student-Recovery.txt';link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
 }
 const close=panel.querySelector('h2 button')
 close.hidden=true
 panel.oncancel=e=>e.preventDefault()
 $('savedKey').onchange=()=>{$('keyDone').disabled=!$('savedKey').checked}
 $('keyDone').onclick=()=>{panel.oncancel=null;panel.close()}
}
function secureForm(title,fields,submit,run){
 displayPanel(title,'<form class=accessForm id=accessForm>'+fields+'<p class=secureStatus id=accessStatus role=alert></p><button class=primary>'+submit+'</button></form>')
 $('accessForm').onsubmit=async e=>{
  e.preventDefault()
  const status=$('accessStatus')
  if(!navigator.onLine){status.textContent='Connect to the internet to update your account.';return}
  if(pending||failed||dirty||uploading){status.textContent='Finish saving your changes first.';return}
  if($('newPass')&&$('newPass').value!==$('confirmPass').value){status.textContent='Passwords do not match.';return}
  pending=true;panel.inert=true
  panel.oncancel=event=>event.preventDefault()
  status.textContent='Updating account…'
  try{await run()}catch(err){status.textContent=err.message}
  finally{pending=false;panel.inert=false;if(!$('keyDone'))panel.oncancel=null}
 }
}
recoveryButton.onclick=()=>{
 const replace=account.hasRecovery
 secureForm(replace?'Replace recovery key':'Set up recovery key',
  '<p>Use a recovery key to reset a forgotten password and keep your records.'+(replace?' Your previous key will stop working immediately.':'')+'</p><input type=hidden autocomplete=username id=verifyName><label>Current password<input type=password id=verifyPass autocomplete=current-password required maxlength=200></label>',
  replace?'Replace key':'Create recovery key',async()=>{
   const kit={}
   const verified=await derive(account.name,$('verifyPass').value,kit)
   if(verified.secret!==account.secret)throw Error('Incorrect password.')
   const result=await vault(account,'enroll',undefined,undefined,kit.backup)
   account.rev=result.revision;account.hasRecovery=true
   checkpoint(account,cached(account).data,false)
   recoveryButton.querySelector('span').textContent='Recovery key'
   showRecoveryKey(account.name,kit.code,replace?'Your previous key no longer works.':'Recovery is ready for your account.')
  })
 $('verifyName').value=account.name
}
$('forgot').onclick=resetButton.onclick=()=>{
 const signedIn=!!account
 const verify=signedIn?'<input autocomplete=username readonly hidden id=rotateUser>':`
 <label>Username<input id=rotateUser required autocomplete=username autocapitalize=none pattern="[a-zA-Z0-9_]{3,32}"></label>
 <label>Recovery key<input type=password id=recoveryCode autocomplete=off required maxlength=100 placeholder="Enter or paste your key"></label>
 <details><summary>Don’t have a key?</summary><p>Still signed in elsewhere? Use Change password under Settings or More. Otherwise check your saved passwords. Without a key, password or signed-in device, your encrypted records can’t be recovered.</p></details>`
 secureForm(signedIn?'Change password':'Reset password',verify+`
 <label>New password<input type=password autocomplete=new-password required minlength=12 maxlength=200 id=newPass placeholder="At least 12 characters"></label>
 <label>Confirm new password<input type=password autocomplete=new-password required minlength=12 maxlength=200 id=confirmPass></label>
 <p>You’ll get a new recovery key. Other devices will need your new password to sync.</p>`,
 signedIn?'Change password':'Reset password',async()=>{
  const name=$('rotateUser').value.toLowerCase()
  const {access,records}=signedIn?{access:account,records:state}:await recoverRecords(name,$('recoveryCode').value)
  const kit={}
  const next=await derive(name,$('newPass').value,kit)
  if(next.secret===access.secret)throw Error('Choose a different password.')
  const data=await pack(next.cipher,JSON.stringify(records))
  if(cached(next)?.queued)throw Error('Sync the saved changes on this device before resetting your password.')
  const result=await vault(access,signedIn?'rotate':'reset',data,next.secret,kit.backup)
  localStorage.removeItem(cacheKey(next))
  localVersion=undefined
  let message='Password changed. Your previous recovery key no longer works.'
  if(signedIn){
   account={...next,name,rev:result.revision,hasRecovery:true}
   checkpoint(account,data,false)
   recoveryButton.querySelector('span').textContent='Recovery key'
   try{await remember(account)}catch{message+=' Sign in again after refreshing.'}
  }else{
   $('userName').value=name;$('pass').value='';$('problem').textContent=''
   $('notice').textContent='Password reset. Log in with your new password.'
   message='Password reset. Save your new key, then log in with your new password.'
  }
  showRecoveryKey(name,kit.code,message)
 })
 $('rotateUser').value=account?.name||$('userName').value
}
resume()
