const cacheName='bs-shell-v1'
const paths=['/','/manifest.webmanifest','/icon180.png','/icon192.png','/icon512.png']
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(cacheName)
 const page=await fetch('/',{cache:'no-store'})
 if(!page.ok||!page.headers.get('content-type')?.includes('text/html'))throw Error('App unavailable')
 await cache.put('/',page)
 await Promise.allSettled(paths.slice(1).map(path=>cache.add(path)))
 await self.skipWaiting()
})()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url)
 if(r.method!=='GET'||u.origin!==location.origin||!paths.includes(u.pathname))return
 event.respondWith((async()=>{
  const cache=await caches.open(cacheName)
  try{
   const response=await fetch(r)
   if(response.ok&&!response.redirected&&(u.pathname!=='/'||response.headers.get('content-type')?.includes('text/html'))){
    await cache.put(u.pathname,response.clone()).catch(()=>{})
    return response
   }
   return await cache.match(u.pathname)||response
  }catch{
   return await cache.match(u.pathname)||Response.error()
  }
 })())
})
