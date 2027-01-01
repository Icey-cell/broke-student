import {analyticsConfig, withUsage} from './analytics.mjs'
import {createHash} from 'node:crypto'
import app from './dist/server/index.js'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
// A closed release must not invite people into an unavailable sign-up flow.
const registrationOpen=process.env.SCOPED_VAULTS==='true'&&process.env.REGISTRATION_ENABLED==='true'&&
 !!process.env.DATABASE_URL
await mkdir('public',{recursive:true})
await import('./legal.mjs')
// Limit script elements to the compiled scripts and the integrity-checked OCR library.
// Existing event attributes still use the site's separate script-src policy.
function protectScripts(html,welcomePage=false){
 if(analyticsConfig(process.env))html=withUsage(html,welcomePage)
 // Only collect page views on the public domain. Never forward query strings or fragments.
 if(process.env.VERCEL_ENV==='production'){
  const analytics=`<script>
;(()=>{
 if(location.origin!=='https://brokestudent.app'||window.redirectingToWelcome||!navigator.onLine)return
 const page=location.pathname==='/welcome.html'?'/welcome.html':'/'
 window.va=function(){(window.vaq=window.vaq||[]).push(arguments)}
 window.va('beforeSend',event=>event.type==='pageview'?{...event,url:location.origin+page}:null)
 const script=document.createElement('script')
 script.src='/_vercel/insights/script.js'
 script.async=true
 document.head.appendChild(script)
})()
</script>`
  html=html.includes('</body>')?html.replace('</body>',analytics+'</body>'):html+analytics
 }
 const hashes=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>
  createHash('sha256').update(m[1].replace(/\r\n?/g,'\n')).digest('base64'))
 const reader=html.match(/readerAsset\('tesseract\.js@[^']+\/tesseract\.min\.js','([0-9a-f]{64})'/)
 if(reader)hashes.push(Buffer.from(reader[1],'hex').toString('base64'))
 const policy="script-src-elem https://brokestudent.app/_vercel/insights/script.js "+hashes.map(hash=>"'sha256-"+hash+"'").join(' ')
 return html.replace(/<meta charset=["']?utf-8["']?>/i,tag=>tag+'<meta http-equiv="Content-Security-Policy" content="'+policy+'">')
}
let welcome=await readFile('welcome.html','utf8')
if(!registrationOpen)welcome=welcome.replace(/When registration is open,[^<]*<b>Log in or sign up<\/b>[^<]*records\./,'New accounts are currently closed. As a guest, you can move your records using Download backup and Restore backup in Settings.')
await writeFile('public/welcome.html',protectScripts(welcome,true))
for(const name of ['bricolage-grotesque','dm-sans']){
 const {data,license}=JSON.parse(await readFile(name+'.font.json','utf8'))
 await writeFile('public/'+name+'.woff2',Buffer.from(data,'base64'))
 await writeFile('public/'+name+'-license.txt',license)
}
for(const file of ['index.html','offline-sw.js','manifest.webmanifest','icon180.png','icon192.png','icon512.png']){
 const r=await app.fetch(new Request('https://example.org/'+file),{})
 if(!r.ok || (file.endsWith('.png')&&!r.headers.get('content-type').includes('png')))throw Error(file)
 if(file==='index.html'){
   const source=await readFile('index.html','utf8')
   if(source!==await r.text())throw Error('Dashboard source and server bundle differ')
   let html=source
    .replace("async function resume(){","async function resume(){const entry=new URLSearchParams(location.search);if(!localStorage.getItem(modeKey)&&!localStorage.getItem(key)){if(entry.get('guest')==='1'){history.replaceState(null,'',location.pathname);return guestAccess()}if(!location.hash&&!location.search&&navigator.onLine&&!matchMedia('(display-mode: standalone)').matches&&!navigator.standalone){window.redirectingToWelcome=true;location.replace('/welcome.html');return}}")
   if(!registrationOpen&&process.env.VERCEL_ENV!=='preview'){
     html=html.replace('<button class=text id=mode>', '<button class=text id=mode hidden disabled style="display:none">')
       .replace("Log in or sign up","Log in")
     if(!html.includes('id=mode hidden disabled')||html.includes('Log in or sign up'))throw Error('Unexpected sign-up controls')
   }
   if(!registrationOpen&&process.env.VERCEL_ENV==='preview'){
     html=html.replace("const kit=creating?{}:undefined","if(creating)throw Error('Preview only. No account was created.');const kit=creating?{}:undefined")
       .replace("$('notice').textContent=''","$('notice').textContent=creating?'Preview only. Use made-up details.':''")
   }
   await writeFile('public/index.html',protectScripts(html))
   continue
 }
 await writeFile('public/'+file,new Uint8Array(await r.arrayBuffer()))
}

// Run only with disposable records on this preview branch. No project credentials.
if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='design/tracker-updates'){
 const {execFileSync}=await import('node:child_process')
 const env={PATH:process.env.PATH,HOME:process.env.HOME,CI:'true'}
 const options={stdio:'inherit',env}
 execFileSync('npm',['install','--prefix','tests','--ignore-scripts','--no-audit','--no-fund','--package-lock=false'],options)
 execFileSync(process.execPath,['tests/tracker.mjs'],options)
 execFileSync(process.execPath,['tests/accounts.mjs','--postgres'],options)
}

// Before Vercel routes production traffic, check the active connection.
// This action never reads record contents or submits a login.
if(process.env.VERCEL_ENV==='production'){
 const {default:handler}=await import('./api/vault.js')
 const res={setHeader(){},status(code){this.code=code;return this},json(value){this.value=value}}
 await handler({method:'POST',headers:{host:'brokestudent.app',origin:'https://brokestudent.app','content-type':'application/json'},body:{action:'check'}},res)
 if(res.code!==200||res.value?.status!=='connected')throw Error('Live database readiness check failed')
 console.log('PASS production database readiness check')
}
