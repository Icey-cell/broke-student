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
    .replace("async function vault(a,action", "const setupKey=location.hash.match(/^#setup=([a-f0-9]{48})$/)?.[1]||'';if(setupKey)history.replaceState(null,'',location.pathname);else $('mode').style.display='none';async function vault(a,action")
    .replace("headers:{'Content-Type':'application/json'},body:JSON.stringify({id:a.id","headers:{'Content-Type':'application/json',...(action==='create'?{'X-Setup':setupKey}:{})},body:JSON.stringify({id:a.id")
    .replace("if(creating&&localStorage.getItem(key)&&confirm", "if(creating&&!setupKey&&localStorage.getItem(key)&&confirm")
    .replace("async function resume(){","async function resume(){if(setupKey)return promptLogin();const entry=new URLSearchParams(location.search);if(!localStorage.getItem(modeKey)&&!localStorage.getItem(key)){if(entry.get('guest')==='1'){history.replaceState(null,'',location.pathname);return guestAccess()}if(!location.hash&&!location.search&&navigator.onLine&&!matchMedia('(display-mode: standalone)').matches&&!navigator.standalone){location.replace('/welcome.html');return}}")
    .replace("creating=false;changeMode()","creating=!!setupKey;changeMode()")
   if(!html.includes("'X-Setup'"))throw Error('Missing setup hook')
   await writeFile('public/index.html',protectScripts(html))
   continue
 }
 await writeFile('public/'+file,new Uint8Array(await r.arrayBuffer()))
}

