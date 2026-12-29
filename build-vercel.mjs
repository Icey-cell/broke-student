import {createHash} from 'node:crypto'
import app from './dist/server/index.js'
import {mkdir,writeFile,readFile} from 'node:fs/promises'
await mkdir('public',{recursive:true})
// Limit script elements to the compiled scripts and the integrity-checked OCR library.
// Existing event attributes still use the site's separate script-src policy.
function protectScripts(html){
 const hashes=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>
  createHash('sha256').update(m[1].replace(/\r\n?/g,'\n')).digest('base64'))
 const reader=html.match(/readerAsset\('tesseract\.js@[^']+\/tesseract\.min\.js','([0-9a-f]{64})'/)
 if(reader)hashes.push(Buffer.from(reader[1],'hex').toString('base64'))
 const policy="script-src-elem "+hashes.map(hash=>"'sha256-"+hash+"'").join(' ')
 return html.replace(/<meta charset=["']?utf-8["']?>/i,tag=>tag+'<meta http-equiv="Content-Security-Policy" content="'+policy+'">')
}
await writeFile('public/welcome.html',protectScripts(await readFile('welcome.html','utf8')))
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
   const html=source
    .replace("async function resume(){","async function resume(){const entry=new URLSearchParams(location.search);if(!localStorage.getItem(modeKey)&&!localStorage.getItem(key)){if(entry.get('guest')==='1'){history.replaceState(null,'',location.pathname);return guestAccess()}if(!location.hash&&!location.search&&navigator.onLine&&!matchMedia('(display-mode: standalone)').matches&&!navigator.standalone){location.replace('/welcome.html');return}}")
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
