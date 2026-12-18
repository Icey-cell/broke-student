import app from './dist/server/index.js'
import {mkdir,writeFile} from 'node:fs/promises'
await mkdir('public',{recursive:true})
for(const file of ['index.html','offline-sw.js','manifest.webmanifest','icon180.png','icon192.png','icon512.png']){
 const r=await app.fetch(new Request('https://example.org/'+file),{})
 if(!r.ok || (file.endsWith('.png')&&!r.headers.get('content-type').includes('png')))throw Error(file)
 await writeFile('public/'+file,new Uint8Array(await r.arrayBuffer()))
}
