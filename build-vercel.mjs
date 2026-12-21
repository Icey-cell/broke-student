import app from './dist/server/index.js'
import {mkdir,writeFile,readFile,copyFile} from 'node:fs/promises'
await mkdir('public',{recursive:true})
await copyFile('welcome.html','public/welcome.html')
for(const name of ['bricolage-grotesque','dm-sans']){
 const {data,license}=JSON.parse(await readFile(name+'.font.json','utf8'))
 await writeFile('public/'+name+'.woff2',Buffer.from(data,'base64'))
 await writeFile('public/'+name+'-license.txt',license)
}
for(const file of ['index.html','offline-sw.js','manifest.webmanifest','icon180.png','icon192.png','icon512.png']){
 const r=await app.fetch(new Request('https://example.org/'+file),{})
 if(!r.ok || (file.endsWith('.png')&&!r.headers.get('content-type').includes('png')))throw Error(file)
 if(file==='index.html'){
   const html=(await r.text())
    .replace("async function vault(a,action", "const setupKey=location.hash.match(/^#setup=([a-f0-9]{48})$/)?.[1]||'';if(setupKey)history.replaceState(null,'',location.pathname);else $('mode').style.display='none';async function vault(a,action")
    .replace("headers:{'Content-Type':'application/json'},body:JSON.stringify({id:a.id","headers:{'Content-Type':'application/json',...(action==='create'?{'X-Setup':setupKey}:{})},body:JSON.stringify({id:a.id")
    .replace("if(creating&&localStorage.getItem(key)&&confirm", "if(creating&&!setupKey&&localStorage.getItem(key)&&confirm")
    .replace("async function resume(){","async function resume(){if(setupKey)return promptLogin();const entry=new URLSearchParams(location.search);if(!localStorage.getItem(modeKey)&&!localStorage.getItem(key)){if(entry.get('guest')==='1'){history.replaceState(null,'',location.pathname);return guestAccess()}if(!location.hash&&!location.search&&navigator.onLine&&!matchMedia('(display-mode: standalone)').matches&&!navigator.standalone){location.replace('/welcome.html');return}}")
    .replace("creating=false;changeMode()","creating=!!setupKey;changeMode()")
   if(!html.includes("'X-Setup'"))throw Error('Missing setup hook')
   await writeFile('public/index.html',html)
   continue
 }
 await writeFile('public/'+file,new Uint8Array(await r.arrayBuffer()))
}

