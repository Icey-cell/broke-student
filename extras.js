const titles=['Total balance','Cash flow','Expenses','Income']
function layout(){
 const order=state.homeOrder
 return Array.isArray(order)&&order.length===4&&titles.every((_,i)=>order.includes(i))?[...order]:[0,1,2,3]
}
function applyHome(){
 const cards=[...document.querySelectorAll('#overview section')]
 for(const i of layout())$('overview').append(cards[i])
}
function customize(order=layout()){
 displayPanel('Arrange Home','<p>Drag cards or use the arrows to change their order.</p>'+order.map((id,i)=>'<div draggable="true" class="tile between arrange"><b>⠿　'+titles[id]+'</b><span><button aria-label="Move up" '+(!i?'disabled':'')+'>↑</button> <button aria-label="Move down" '+(i===3?'disabled':'')+'>↓</button></span></div>').join('')+'<button class=primary id=saveOrder>Save layout</button><button class=text onclick="customize([0,1,2,3])">Reset order</button>')
 let from
 function moveCard(a,b){order.splice(b,0,order.splice(a,1)[0]);customize(order)}
 panel.querySelectorAll('.arrange').forEach((el,i)=>{
 const [up,down]=el.querySelectorAll('button')
 up.onclick=()=>moveCard(i,i-1)
 down.onclick=()=>moveCard(i,i+1)
 el.ondragstart=e=>{from=i;e.dataTransfer.setData('text/plain',titles[order[i]])}
 el.ondragover=e=>e.preventDefault()
 el.ondrop=e=>{e.preventDefault();if(from!=null)moveCard(from,i)}
 })
 $('saveOrder').onclick=()=>{state.homeOrder=order;panel.close();save()}
}
async function readerAsset(path,digest){
 const r=await fetch('https://cdn.jsdelivr.net/npm/'+path,{credentials:'omit',referrerPolicy:'no-referrer'})
 const raw=await r.arrayBuffer()
 if(!r.ok||hex(await crypto.subtle.digest('SHA-256',raw))!==digest)throw Error('Reader download failed')
 return raw
}
// English OCR often merges the rupee sign with the first digit. Locate the
// two top strokes and descending leg, then put the marker back by position.
function separateRupees(ctx){
 const {width:w,height:h}=ctx.canvas
 const p=ctx.getImageData(0,0,w,h).data,ink=new Uint8Array(w*h)
 for(let i=0;i<ink.length;i++)ink[i]=p[4*i+1]<135?1:0
 const marks=[],stack=[]
 for(let start=0;start<ink.length;start++){
 if(!ink[start])continue
 let left=w,right=0,top=Math.floor(start/w),bottom=top
 stack.push(start)
 ink[start]=0
 while(stack.length){
 const idx=stack.pop(),x=idx%w,y=Math.floor(idx/w)
 if(x<left)left=x
 if(x>right)right=x
 if(y>bottom)bottom=y
 if(ink[idx-1]){stack.push(idx-1);ink[idx-1]=0}
 if(ink[idx+1]){stack.push(idx+1);ink[idx+1]=0}
 if(ink[idx-w]){stack.push(idx-w);ink[idx-w]=0}
 if(ink[idx+w]){stack.push(idx+w);ink[idx+w]=0}
 }
 const a=right-left+1,b=bottom-top+1
 if(b<13||b>w*.17||a/b<.40||a/b>.93||left<2||right>=w-4)continue
 const density=(y,x1,x2)=>{
 let n=0
 for(let x=x1;x<=x2;x++)if(p[4*(y*w+x)+1]<145)n++
 return n/(x2-x1+1)
 }
 let first=false,gap=false,second=false,leg=false
 for(let i=0;i<b*.45;i++){
 const n=density(top+i,left,right)
 if(i<b*.13&&n>.76)first=true
 if(first&&n<.52&&density(top+i,left,left+Math.floor(a*.22))<.1)gap=true
 if(gap&&i>=b*.14&&n>.77)second=true
 }
 if(!second)continue
 for(let y=bottom;y>bottom-b*.15;y--)if(density(y,left+Math.floor(a*.47),right)>.17&&density(y,left,left+Math.floor(a*.22))<.1)leg=true
 if(!leg)continue
 let neighbor=0
 for(let y=top;y<=bottom;y++)if(density(y,right+1,Math.min(w-1,right+Math.ceil(b*.75)))>.06)neighbor++
 if(neighbor<b*.6)continue
 marks.push({left,right,top,bottom})
 }
 ctx.fillStyle='white'
 for(const m of marks)ctx.fillRect(m.left,m.top,m.right-m.left+1,m.bottom-m.top+1)
 return marks
}
function monetaryText(data,marks){
 if(!marks.length||!data.lines?.length)return data.text
 return data.lines.map(line=>line.words.map(word=>{
 const {x0,y0,y1}=word.bbox
 const i=marks.findIndex(m=>x0>=m.right-2&&x0-m.right<(m.bottom-m.top)*.85&&y0<=(m.top+m.bottom)/2&&y1>=(m.top+m.bottom)/2)
 if(i<0)return word.text
 marks.splice(i,1)
 return '₹'+word.text
 }).join(' ')).join('\n')
}
// Remove slow variations in brightness caused by shadows on paper.
function paperContrast(ctx){
 const {width:w,height:h}=ctx.canvas
 const img=ctx.getImageData(0,0,w,h),p=img.data
 const stride=w+1,integral=new Uint32Array((h+1)*stride),r=Math.max(16,Math.floor(w/40))
 for(let y=0;y<h;y++){
 let sum=0
 for(let x=0;x<w;x++){
 sum+=p[(y*w+x)*4+1]
 integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+sum
 }
 }
 for(let y=0;y<h;y++){
 const t=Math.max(0,y-r),b=Math.min(h,y+r+1)
 for(let x=0;x<w;x++){
 const l=Math.max(0,x-r),e=Math.min(w,x+r+1),i=(y*w+x)*4
 const mean=(integral[b*stride+e]-integral[b*stride+l]-integral[t*stride+e]+integral[t*stride+l])/((b-t)*(e-l))
 p[i]=p[i+1]=p[i+2]=mean<70?255:255+(p[i+1]-mean+9)*4
 }
 }
 ctx.putImageData(img,0,0)
}

async function readPhoto(file,status){
 const img=new Image(),url=URL.createObjectURL(file)
 try{img.src=url;await img.decode()}finally{URL.revokeObjectURL(url)}
 const canvas=document.createElement('canvas'),scale=Math.min(2600/Math.max(img.width,img.height),2)
 canvas.width=img.width*scale;canvas.height=img.height*scale
 const ctx=canvas.getContext('2d')
 ctx.drawImage(img,0,0,canvas.width,canvas.height)
 const pixels=ctx.getImageData(0,0,canvas.width,canvas.height)
 let total=0
 for(let i=0;i<pixels.data.length;i+=4)total+=pixels.data[i+1]
 if(total<pixels.data.length*30){
 for(let i=0;i<pixels.data.length;i+=4)for(let j=0;j<3;j++)pixels.data[i+j]=255-pixels.data[i+j]
 ctx.putImageData(pixels,0,0)
 }
 const [lib,thread,core,data]=await Promise.all([
 readerAsset('tesseract.js@5.1.1/dist/tesseract.min.js','a8e29918d098b2b06e1012bdaeffb4aec0445c5d5654709023e0bd1f442a80e8'),
 readerAsset('tesseract.js@5.1.1/dist/worker.min.js','aca1229639fc9907d86f96e825955a2b7c5716d17f3bc3acd71f9c7ab66181fc'),
 readerAsset('tesseract.js-core@5.1.1/tesseract-core-lstm.wasm.js','8f04aa0cc81e7bde33f80e92fa01a7a665f0b4884d098acf5de9c7104a11dfaa'),
 readerAsset('@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz','45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91')])
 if(!status.isConnected||!panel.open)return ''
 if(!window.Tesseract){
 const script=document.createElement('script')
 script.textContent=new TextDecoder().decode(lib)
 document.head.append(script);script.remove()
 }
 const langURL=URL.createObjectURL(new Blob([data]))
 const bridge='const fetchAsset=self.fetch.bind(self);self.fetch=(url,opts)=>String(url).startsWith("data:")?fetchAsset(url,opts):fetchAsset('+JSON.stringify(langURL)+');'
 const workerPath=URL.createObjectURL(new Blob([bridge,core,'\n;',thread],{type:'text/javascript'}))
 let worker
 try{
 status.textContent='Reading text…'
 worker=await Tesseract.createWorker('eng',1,{workerPath,workerBlobURL:false,cacheMethod:'none'})
 await worker.setParameters({tessedit_pageseg_mode:'6'})
 const mode=$('scanMode').selectedIndex
 if(mode!==0&&canvas.height>canvas.width*1.55){
 const grouped=await paymentText(worker,pixels,status)
 if(grouped&&grouped.split('\n').some(l=>scanCategory(l))&&tagged(grouped.split('\n')).some(x=>x.date))return grouped
 }
 const marks=separateRupees(ctx)
 const raw=monetaryText((await worker.recognize(canvas)).data,marks)
 if(mode===1||!status.isConnected||!panel.open)return raw
 if((mode===0||looksLikeBill(raw))&&!receiptRows(raw.split(/\n/).map(x=>x.trim()).filter(Boolean))[0]?.confirmed){
 status.textContent='Checking the bill total…'
 paperContrast(ctx)
 const retry=(await worker.recognize(canvas)).data.text
 const rank=t=>{const row=receiptRows(t.split(/\n/).map(x=>x.trim()).filter(Boolean))[0];return row?(row.confirmed?8:row.check?1:4)+Number(!!row.date):0}
 if(rank(retry)>rank(raw))return retry
 }
 return raw
 }finally{worker?.terminate();URL.revokeObjectURL(workerPath);URL.revokeObjectURL(langURL)}
}
async function paymentText(worker,p,status){
 const {width:w,height:h,data}=p
 if(h<w)return ''
 // Preserve low-contrast green credits in dark screenshots. Work on the
 // OCR copy only, so ordinary receipt recognition keeps its original pixels.
 const green=new Uint8Array(w*h)
 for(let y=0;y<h;y++)for(let x=Math.floor(w*.55);x<w*.955;x++){
 const k=y*w+x,i=k*4
 // A green amount on a dark background is magenta after inversion.
 if(data[i]-data[i+1]>38&&data[i+2]-data[i+1]>20){
 green[k]=1
 data[i]=data[i+1]=data[i+2]=0
 }
 }
 const ink=(x,y)=>y>=0&&y<h&&data[(y*w+x)*4+1]<110
 const bands=[]
 let last=-100
 for(let y=0;y<h;y++){
 let n=0
 for(let x=Math.floor(.212*w);x<.67*w;x++)if(ink(x,y))n++
 if(n<w*.004)continue
 if(y-last>w*.006)bands.push({top:y})
 bands.at(-1).end=last=y
 }
 const centers=bands.map(b=>(b.top+b.end)/2)
 async function read(j,l,r,size=40,retry=false){
 const b={top:bands[j].top-3,end:bands[j].end+3},s=size/(b.end-b.top+1)
 const c=document.createElement('canvas'),t=document.createElement('canvas')
 c.width=r-l;c.height=b.end-b.top+1
 c.getContext('2d').putImageData(p,-l,-b.top)
 t.width=c.width*s+32;t.height=size+24
 const ctx=t.getContext('2d')
 ctx.fillStyle='white';ctx.fillRect(0,0,t.width,t.height)
 ctx.filter='contrast(200%)'
 ctx.drawImage(c,16,12,c.width*s,size)
 const result=(await worker.recognize(t)).data
 const text=result.text.trim().replace(/\s+/g,' ')
 if(retry&&result.confidence<80){
 const alt=await read(j,l,r,32)
 if(alt.confidence>result.confidence&&alt.text.length>=text.length*.8)return alt.text
 }
 return size===32?{text,confidence:result.confidence}:text
 }
 // Row labels may run into the rightmost third. Locate the small isolated
 // sign followed by the currency glyph, rather than assuming a fixed column.
 const lines=[]
 let statement='',count=0
 for(let j=0;j<bands.length-1;j++){
 const y=centers[j],b=bands[j]
 if((b.end-b.top)<w*.022)continue
 // A merchant can wrap across lines of the same font size. Find the
 // smaller timestamp under the last line, then look for its category.
 let stamp=j+1
 const gap=k=>(centers[k]-centers[k-1])/w
 while(stamp+1<bands.length&&stamp<=j+3&&gap(stamp)<.056&&
       bands[stamp].end-bands[stamp].top>=w*.027)stamp++
 if(Math.abs(gap(stamp)-.061)>.019)continue
 const hasTag=stamp+1<bands.length&&Math.abs(gap(stamp+1)-.061)<.019
 const groups=[]
 let prev=-2
 for(let x=Math.floor(w*.52);x<w*.955;x++){
 for(let k=b.top-3;k<=b.end+3;k++)if(ink(x,k)){
 if(x>prev+1)groups.push({start:x,top:k,end:x,bottom:k})
 const g=groups.at(-1)
 g.top=Math.min(g.top,k);g.bottom=Math.max(g.bottom,k)
 g.end=prev=x
 }
 }
 if(groups.length<3||groups.at(-1).end<w*.865)continue
 const h=g=>g.bottom-g.top+1
 const q=groups.findLastIndex((g,k)=>{
 const symbol=groups[k+1]
 return k+2<groups.length&&g.start>w*.55&&g.end-g.start>=w*.007&&h(g)<w*.026&&
 Math.abs((g.top+g.bottom)/2-y)<w*.013&&symbol.start-g.end>w*.007&&
 symbol.start-g.end<w*.037&&h(symbol)>w*.02
 })
 if(q<0)continue
 if(!panel.open||!status.isConnected)return ''
 status.textContent='Reading payment '+(count+1)+'…'
 const sign=groups[q],currency=groups[q+1]
 if(!lines.length){
 await worker.setParameters({tessedit_pageseg_mode:'7'})
 for(let n=j-1;n>=0&&n>=j-7;n--){
 const band=bands[n]
 if(band.end-band.top<w*.024||band.end-band.top>w*.051)continue
 const candidate=await read(n,Math.floor(.048*w),Math.floor(.60*w))
 if(/\b20\d{2}\b/.test(candidate)){statement=candidate;break}
 }
 }
 const left=currency.end+1
 await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789.,'})
 let value=await read(j,left,Math.floor(.955*w))
 // Reject lost decimal points and extra leading digits.
 const digits=groups.slice(q+2)
 const dot=digits.findIndex(g=>h(g)<w*.009&&g.top>y)
 if(dot>=0&&!/[.,]/.test(value)&&digits.length-dot<=3){
 const places=digits.length-dot-1
 if(places>0&&value.length===digits.length-1)value=value.slice(0,-places)+'.'+value.slice(-places)
 }
 await worker.setParameters({tessedit_char_whitelist:''})
 // Give identical names the same crop even when the prices differ in width.
 let right=sign.start-2
 while(right>w*.50){
 let blank=true
 for(let k=b.top;k<=b.end;k++)if(ink(right,k)){blank=false;break}
 if(!blank)break
 right--
 }
 right=Math.min(sign.start-2,Math.ceil(right/(w*.05)+.2)*Math.floor(w*.05))
 let name=await read(j,Math.floor(w*.198),right,40,stamp>j+1)
 // Retry a possible doubled initial in single-word mode.
 if(/^([a-z])\1/i.test(name)&&name.length<=8){
 await worker.setParameters({tessedit_pageseg_mode:'8'})
 const alt=(await read(j,Math.floor(w*.198),Math.floor(w*.45))).replace(/^[^a-z]+/i,'')
 if(alt.toLowerCase()===name.slice(1).toLowerCase())name=alt
 await worker.setParameters({tessedit_pageseg_mode:'7'})
 }
 for(let k=j+1;k<stamp;k++){
 const extra=await read(k,Math.floor(.198*w),Math.floor(.77*w))
 if(extra)name+=' '+extra
 }
 const date=await read(stamp,Math.floor(w*.198),Math.floor(w*.68))
 const cat=hasTag?await read(stamp+1,Math.floor(w*.265),Math.floor(w*.68)):''
 let colored=0
 for(let k=b.top;k<=b.end;k++)for(let x=currency.start;x<w*.95;x++)colored+=green[k*w+x]
 const credit=h(sign)>w*.011||colored>w*w*.00012
 if(name&&value){
 lines.push(name+(credit?' + Rs ':' - Rs ')+value,date,cat)
 count++
 }
 j=stamp+Number(hasTag)
 }
 await worker.setParameters({tessedit_pageseg_mode:'6'})
 return [statement,...lines].filter(Boolean).join('\n')
}
const scanCategories=['Money Received','Money Transfer','Groceries','Travel','Health','Entertainment','Fuel','Utilities','Cashback','Refund','Salary','Mobile Recharge','Education','Personal Care','Medical','Gifts','Rent','Bills','Food','Shopping','Transport']
function scanCategory(label){
 const clean=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
 const text=clean(label)
 return unique([...scanCategories,...catsAll()]).filter(c=>clean(c)).sort((a,b)=>b.length-a.length).find(c=>text.endsWith(clean(c)))
}
function tagged(lines){
 const rows=[]
 let year=period.slice(0,4)
 const payment=/^(.+?)\s*(?:([+−–—-])\s*(?:₹|rs\.?|inr|[?€£])?|(?:₹|rs\.?|inr))\s*([\d,]+(?:\.\d{1,2})?)\s*$/i
 const month=/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(20\d{2})\b/i
 lines.forEach((line,i)=>{
 const header=line.match(month)
 if(header){year=header[1];return}
 const m=line.match(payment)
 if(!m||/\btotal\b|balance|rewards?|coins|pending|failed|cancelled/i.test(line))return
 // Stop at the next payment, even when two payments share a name or time.
 let note=m[1].trim(),date,tag,stamp=false
 for(let k=i+1;k<lines.length&&k<=i+5;k++){
 const text=lines[k]
 const day=!stamp&&readDate(text,year)
 if(day){date=day;stamp=true;continue}
 if(payment.test(text)||month.test(text))break
 if(/\b(failed|pending|cancelled)\b/i.test(text))return
 if(/^(from|in|to)$/i.test(text))continue
 if(!stamp){
 if(/\d+:\d\d/.test(text)){stamp=true;continue}
 if(/^[\p{L}\d .&'’(),\/-]+$/u.test(text))note+=' '+text
 }else{tag=scanCategory(text);break}
 }
 if(!stamp)return
 const inc=m[2]==='+'||(!m[2]&&(/^(Money Received|Salary|Refund|Cashback)$/i.test(tag)||/received from|credited/i.test(note))),amount=Number(m[3].replaceAll(',',''))
 const cat=tag||guessCategory(note,inc)
 if(amount>0&&amount<=999999999)rows.push({note,inc,amount,date,cat})
 })
 return rows
}

// Only consume image data. Text paste and Home card reordering stay native.
function canScanImage(){
 if($('gate')?.open||drawer.open)return false
 if(panel.open)return !!$('scanTools')
 return !box.open||!!box.querySelector('button[onclick="scan()"]')
}
function scanFile(file){
 if(!file||!file.type.startsWith('image/')||!canScanImage())return
 if(!panel.open)scan()
 $('photo').loadImage(file)
}
document.addEventListener('paste',e=>{
 if(!canScanImage())return
 const file=Array.from(e.clipboardData?.files||[]).find(f=>f.type.startsWith('image/'))
 if(file){e.preventDefault();scanFile(file)}
})
const dropHint=document.createElement('div')
dropHint.id='dropHint';dropHint.textContent='Drop a receipt or payment screenshot'
document.body.append(dropHint)
function dragging(active){
 document.documentElement.classList.toggle('imageDrag',active)
 dropHint.hidden=!active||panel.open||box.open
}
dragging(false)
document.addEventListener('dragover',e=>{
 if(!e.dataTransfer.types.includes('Files'))return
 e.preventDefault()
 e.dataTransfer.dropEffect=canScanImage()?'copy':'none'
 dragging(canScanImage())
})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)dragging(false)})
window.addEventListener('blur',()=>dragging(false))
document.addEventListener('dragend',()=>dragging(false))
document.addEventListener('drop',e=>{
 dragging(false)
 if(!e.dataTransfer.types.includes('Files'))return
 e.preventDefault()
 const file=Array.from(e.dataTransfer.files).find(f=>f.type.startsWith('image/'))
 if(file)scanFile(file)
 else if(panel.open&&$('scanStatus'))$('scanStatus').textContent='Drop a PNG or JPG image.'
})
function scan(){
 panel.innerHTML=`<h2>Scan transactions<button aria-label="Close" id=closeScan>×</button></h2>
 <div id=scanStage><div id=scanBody><div id=scanTools>
 <button id=chooseScan type=button>
 <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m4 18 5-5 3 3 4-5 5 6"/></svg>
 <b>Drop or choose an image</b><small>Paste with ⌘V or Ctrl+V</small></button>
 <input id=photo type=file accept="image/*" hidden style="display:none">
 <input id=camera type=file capture=environment accept="image/*" hidden style="display:none">
 <div class=scanActions><button id=take>Take photo</button><button id=pasteImage>Paste image</button></div>
 <label>Image type<select id=scanMode><option>Receipt</option><option>Payment history</option><option selected>Auto detect</option></select></label>
 <small>Images stay on this device.</small></div>
 <div class=between><small role=status id=scanStatus></small><button class=text id=again hidden>Change image</button></div>
 <div id=review></div><details id=manual><summary>Paste or correct text</summary><textarea id=ocrText rows=7 style="width:100%;font:inherit"></textarea><button class=primary id=parsePhoto>Review entries</button></details></div>
 <div id=scanBusy role=status hidden><span id=reading></span><div class=scanPath></div><small>Images stay on this device</small></div></div>`
 const status=$('scanStatus'),stage=$('scanStage'),body=$('scanBody'),busy=$('scanBusy'),reading=$('reading')
 const ease='cubic-bezier(.22,.75,.2,1)'
 const motion=(el,frames,duration=260)=>reduced.matches?null:el.animate(frames,{duration,easing:ease})
 panel.showModal()
 panel.scrollTop=0
 const entrance=motion(panel,[{opacity:0,transform:desktop.matches?'translate3d(0,12px,0) scale(.98)':'translate3d(0,40px,0)'},{opacity:1,transform:'none'}],290)
 let closing=false
 function dismiss(e){
 e.preventDefault()
 if(closing)return
 closing=true;job++
 const exit=motion(panel,[{opacity:1,transform:'none'},{opacity:0,transform:'translate3d(0,16px,0)'}],160)
 if(exit)exit.onfinish=()=>{if(stage.isConnected)panel.close()}
 else panel.close()
 }
 $('closeScan').onclick=dismiss
 panel.addEventListener('cancel',dismiss)
 panel.addEventListener('close',()=>{job++;panel.removeEventListener('cancel',dismiss)},{once:true})
 function transition(change){
 const oldHeight=panel.offsetHeight
 change()
 body.inert=false
 stage.classList.remove('reading')
 busy.hidden=true
 panel.scrollTop=0
 const height=panel.offsetHeight
 // A bottom sheet can slide into place without laying out every row on every frame.
 if(!desktop.matches&&height>oldHeight){
 motion(panel,[{transform:'translate3d(0,'+(height-oldHeight)+'px,0)'},{transform:'translate3d(0,0,0)'}],300)
 }else if(height!==oldHeight)motion(panel,[{height:oldHeight+'px'},{height:height+'px'}],290)
 motion(body,[{opacity:0,transform:'translate3d(0,8px,0)'},{opacity:1,transform:'none'}],260)
 }
 $('again').onclick=()=>transition(()=>{
 $('scanTools').hidden=false;$('again').hidden=true;$('review').innerHTML='';status.textContent='';$('manual').open=false
 })
 $('take').onclick=()=>$('camera').click()
 $('chooseScan').onclick=()=>$('photo').click()
 $('pasteImage').onclick=async()=>{
 try{
 const items=await navigator.clipboard.read()
 for(const item of items){
 const type=item.types.find(t=>t.startsWith('image/'))
 if(type){const file=await item.getType(type);if(panel.open&&status.isConnected)scanFile(file);return}
 }
 status.textContent='Copy an image first, then paste it here.'
 }catch{status.textContent='Use ⌘V or Ctrl+V, or choose an image from your device.'}
 }
 $('parsePhoto').onclick=()=>transition(reviewPhoto)
 $('scanMode').onchange=()=>{if($('ocrText').value)transition(reviewPhoto)}
 let job=0
 $('photo').onchange=$('camera').onchange=e=>{
 const file=e.target.files[0];e.target.value=''
 if(file)scanFile(file)
 }
 $('photo').loadImage=async file=>{
 if(closing||!busy.hidden)return
 const current=++job
 panel.scrollTop=0
 body.inert=true
 reading.textContent='Preparing image…'
 busy.hidden=false
 stage.classList.add('reading')
 motion(busy,[{opacity:0},{opacity:1}],180)
 if(entrance?.playState==='running')await entrance.finished.catch(()=>{})
 if(current!==job||!stage.isConnected)return
 let timer
 try{
 const raw=await Promise.race([readPhoto(file,reading),new Promise((_,reject)=>{timer=setTimeout(reject,60000)})])
 if(!status.isConnected||!panel.open||job!==current)return
 $('ocrText').value=raw
 transition(reviewPhoto)
 }catch{
 if(status.isConnected&&job===current)transition(()=>{
 $('review').innerHTML='';$('ocrText').value=''
 status.textContent='Could not read this image. Try another photo or paste its text.'
 $('scanTools').hidden=false;$('again').hidden=true;$('manual').open=true
 })
 }finally{clearTimeout(timer)}
 }
}
function readDate(line,year=period.slice(0,4)){
 if(/yesterday/i.test(line))return new Date(Date.parse(today())-86400000).toISOString().slice(0,10)
 if(/\btoday\b/i.test(line))return today()
 const clean=line.replace(/\b\d{1,2}\s*:\s*\d\d\s*(?:am|pm)?/ig,'')
 const isoDay=clean.match(/\b20\d\d-\d\d-\d\d\b/)?.[0]
 if(isoDay)return isoDay
 const m=clean.match(/\b(\d{1,2})[ ./-]+(\d{1,2}|[a-z]{3,9})\b(?:[ ,./-]+(\d{4}|\d{2})\b)?/i)
 if(!m||(!m[3]&&Number(m[2])))return
 const monthNo=Number(m[2])||'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[2].slice(0,3).toLowerCase())+1
 if(monthNo<1||monthNo>12)return
 const result=(m[3]||year).padStart(4,'20')+'-'+String(monthNo).padStart(2,'0')+'-'+m[1].padStart(2,'0')
 if(Number.isFinite(Date.parse(result))&&new Date(result).toISOString().startsWith(result))return result
}
function guessCategory(note,inc){
 const match=state.items.find(x=>x.inc===inc&&x.note&&x.note.toLowerCase()===note.toLowerCase())
 if(match)return match.cat
 if(inc)return /salary|payroll/i.test(note)?'Pay':/allowance/i.test(note)?'Allowance':/refund/i.test(note)?'Refund':/cashback/i.test(note)?'Cashback':/scholarship/i.test(note)?'Scholarship':'Money Received'
 if(/grocer|supermarket|\bmart\b/i.test(note))return 'Groceries'
 return [['Food',/food|cafe|swiggy|restaurant|zomato|momo|pizza|coffee|bakery|kitchen|canteen|burger|grocery|mcdonald/i],['Transport',/uber|ola\b|rapido|metro|railway|petrol|taxi/i],['Study',/book|college|tuition|school|stationer/i],['Shopping',/amazon|flipkart|mall|myntra|store/i],['Bills',/recharge|electric|airtel|jio/i],['Rent',/rent|hostel/i],['Fun',/cinema|netflix|movie/i]].find(x=>x[1].test(note))?.[0]||'Other'
}
function looksLikeBill(text){
 return /\b(?:amount paid|total due|bill amount|amount payable|final amount|tax invoice|gstin|fssai|[csi]gst|sub[ -]?total|grand total|total payable|net payable|amount due|order total|net amount|bill total|take[ -]?out total|total includes|total amount)\b|^\s*total\s*[:₹\d]/im.test(text)
}
function scanMoney(value){
 const s=value.replace(/\s+/g,'')
 if(!/^(?:\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.\d{1,2})?$/.test(s))return 0
 const n=Number(s.replaceAll(',',''))
 return n>0&&n<=999999999?n:0
}
function receiptRows(lines){
 lines=lines.slice()
 const choices=[],tax=new Map(),text=lines.join(' ')
 let subtotal,taxTotal,issue,date,merchant=''
 const known=/mcdonald|mcdindia|mc\s*aloo\s*tikki/i.test(text)
 for(let i=0;i<lines.length;i++){
 const line=lines[i].replace(/\s+/g,' ').trim()
 if(!issue&&!/pursuant|notif|\bdtd\b|expiry|valid till/i.test(line)){
 const d=readDate(line)
 if(d&&/\b(?:date|ord|bill|invoice|transaction)\b/i.test(line))issue=d
 else if(!date&&d)date=d
 }
 if(!merchant&&i<5&&/[a-z]{3}/i.test(line)&&!/[#@:%]|\d{4}|\b(invoice|tax|fssai|gst|gstin|receipt|total|bill|payment|date|address|phone|customer|service|order|item|qty|cashier|upi|cash|cgst|sgst)\b/i.test(line))merchant=line
 const normalized=line.replace(/[|]/g,' ').replace(/t[o0]ta[l1i]/ig,'total').replace(/(\d)\s*[.:]\s*(\d\d)\s*$/,'$1.$2').trim()
 const match=normalized.match(/^(.+?)(?:\s+|[:=]|(?=₹))\s*(?:₹|rs\.?|inr|[$€£])?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:\/-|inr|rs\.?)?$/i)
 if(!match){
 if(/^(?:(?:grand|net|bill|take[ -]?out) )?total\s*:?$|^(?:amount paid|net payable|upi)\s*:?$/i.test(normalized)&&/^(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d\d)?$/i.test(lines[i+1]||'')){
 lines[i+1]=normalized+' '+lines[i+1]
 }
 continue
 }
 const label=match[1].toLowerCase().replace(/[^a-z0-9%]+/g,' ').trim()
 const amount=scanMoney(match[2])
 if(amount&&/^(?:total includes? gst(?: of)?|total tax|gst amount|total gst)$/.test(label)){taxTotal=amount;continue}
 if(!amount||/\b(?:id|ref|txn|reference|number|no|gstin|change|tendered|balance|items|qty|saving|discount|round|includes|including|inclusive|tax|date|time|points|invoice no)\b/.test(label))continue
 if(/^sub ?total$/.test(label)){subtotal=amount;continue}
 const kind=label.match(/^(cgst|sgst|igst|vat)\b/)
 if(kind){tax.set(kind[1],amount);continue}
 const total=/^(?:(?:grand|final|bill|invoice|net|take out|takeout|dine in|order|gross) )?total(?: amount| due| payable| inr| rs)?$|^(?:amount (?:due|payable|paid)|net (?:amount|payable)|payable|to pay|you paid|bill amount|final amount|total paid)$/.test(label)
 const tender=/^(?:upi|cash|card|visa|credit card|debit card|paid|paid by upi|payment via upi|phonepe|google pay)$/.test(label)
 if(!total&&!tender)continue
 if(!match[2].includes('.')&&amount>=10000&&!/₹|\b(?:rs|inr)\b|,/.test(normalized))continue
 choices.push({amount,total,line})
 }
 if(!choices.length)return []
 const taxes=taxTotal||[...tax.values()].reduce((a,b)=>a+b,0)
 const expected=subtotal&&taxes?Math.round((subtotal+taxes)*100):0
 for(const c of choices){
 c.math=!!expected&&Math.round(c.amount*100)===expected
 c.repeat=choices.some(o=>o.total!==c.total&&o.amount===c.amount)
 c.score=Number(c.math)*8+Number(c.repeat)*4+Number(c.total)*2+Number(/grand|net payable|amount paid/i.test(c.line))
 }
 choices.sort((a,b)=>b.score-a.score)
 const best=choices[0]
 const conflict=choices.some(c=>c.amount!==best.amount)
 const confirmed=best.math||best.repeat&&!conflict
 const check=best.amount>=10000||!confirmed&&(conflict||!!expected||!best.total)
 if(!confirmed&&best.amount>=10000)return []
 const note=known?"McDonald's":merchant||(/restaurant/i.test(text)?'Restaurant':'Receipt')
 const cat=known?'Food':guessCategory(note,false)
 const evidence=check?'Verify total against bill':confirmed?(best.math?'Subtotal + tax matches total':'Total matches payment'):'Check bill total'
 return [{note,cat:cat==='Other'&&/restaurant|burger|fries|dine.in|pizza|sandwich|coffee/i.test(text)?'Food':cat,amount:best.amount,date:issue||date,inc:false,confirmed,check,evidence}]
}
function paymentRows(lines){
 const blocked=/failed|unsuccessful|declined|pending|cancelled|canceled|processing|reversed|request sent|payment request/i
 const ignore=/balance|total spent|total received|total payments|opening bal|closing bal|reference|\b(?:ref|utr|rrn|txn id|invoice|gstin|fssai|transaction id|upi id|order id|coins|rewards|cashback offer)\b/i
 const direction=/\b(received(?: from)?|credited(?: to)?|paid(?: to)?|sent(?: to)?|debited(?: from)?|payment to|transfer to|refund(?:ed)?|cashback)\b/i
 const datePart=/\b(?:20\d\d-\d\d-\d\d|\d{1,2}[ ./-](?:[a-z]{3,9}|\d\d?)[, ./-]+(?:20\d\d|\d\d)|\d{1,2} [a-z]{3,9}|today|yesterday)\b/i
 const cleaned=s=>s.replace(/\b\d{1,2}:\d\d(?::\d\d)?\s*(?:am|pm)?/ig,'').replace(datePart,m=>readDate(m)?' ':m).replace(/\s+/g,' ').trim()
 const transaction=/^(.*?)(?:^|\s|(?=[₹$+−]))([+−–—-]?\s*(?:₹|rs\.?|inr|[$€£])?\s*[+−–—-]?\s*)(\d[\d,]*(?:\.\d{1,3})?)\s*(?:\(?\s*(cr|dr|credit|debit)\s*\)?)?\s*$/i
 const rows=[]
 let lastDate
 for(let i=0;i<lines.length;i++){
 const line=lines[i]
 if(ignore.test(line)||blocked.test(line))continue
 const sameDate=readDate(line)
 if(sameDate)lastDate=sameDate
 const m=cleaned(line).replace(/([+−-])['’]\s*/g,'$1 ').match(transaction)
 if(!m)continue
 let label=m[1].trim(),prefix=m[2].trim(),suffix=m[4]||''
 const prev=lines[i-1]||'',next=lines[i+1]||'',after=lines[i+2]||''
 if(blocked.test(next)&&!transaction.test(next)||blocked.test(after)&&readDate(next)&&!transaction.test(after))continue
 if(blocked.test(prev)&&!transaction.test(prev)&&!transaction.test(lines[i-2]||''))continue
 if(!label&&(ignore.test(prev)||blocked.test(prev)))continue
 if(!label&&direction.test(next)&&!transaction.test(next))label=next
 else if(!label&&prev&&!readDate(prev)&&!transaction.test(prev)&&!ignore.test(prev))label=prev
 if(/^(paid to|sent to|received from|transfer to|payment to)$/i.test(prev)&&!direction.test(label))label=prev+' '+label
 const bank=label.match(/\bUPI[ /-]+(DR|CR)[ /-]+(?:\d+[ /-]+)?([^/]+)/i)
 if(bank){suffix=bank[1];label=bank[2]}
 const hint=readDate(next)?after:next
 const context=/^(?:credited to|debited from|money received|money transfer)/i.test(hint)&&!transaction.test(hint)?hint:''
 if(!prefix&&!suffix&&!bank&&!direction.test(label)&&!context)continue
 if(!prefix&&!suffix&&!bank&&/\d{5,}/.test(m[3]))continue
 const credit=/cr/i.test(suffix)||prefix.includes('+')||/received|credited|refund|cashback/i.test(label+' '+context)
 const debit=/dr|debit/i.test(suffix)||/[−–—-]/.test(prefix)||/paid|sent|debited|transfer to|payment to|money transfer/i.test(label+' '+context)
 if(credit===debit)continue
 const raw=m[3],amount=scanMoney(raw.replace(/^(\d{1,3})\.(\d{3})$/,'$1,$2'))
 if(!amount||amount>=10000000||(!prefix&&!suffix&&amount>=10000))continue
 const note=label.replace(direction,'').replace(/^\s*(?:to|from)\b|^[ :|•]+/gi,'').trim()
 if(!/[\p{L}]/u.test(note)||ignore.test(note)||/payment successful|transactions?|^upi$|^\w+@|\d{8,}/i.test(note))continue
 const following=label===next?after:next
 const groupDate=lastDate&&readDate(following)&&!cleaned(following)&&!/:/.test(following)&&!direction.test(prev)&&label!==next
 const date=sameDate||(groupDate&&lastDate)||(!transaction.test(cleaned(following))&&readDate(following))||lastDate||undefined
 const inc=credit
 const cat=scanCategory(context)||guessCategory(note,inc)
 rows.push({date,note,amount,inc,cat,check:amount>=10000||/\.\d{3}$/.test(raw)||(!prefix&&!suffix)})
 }
 return rows
}
function parseLines(text,receipt){
 // OCR sometimes leaves a stray stroke between a sign and the rupee symbol.
 const lines=text.split(/\n/).map(s=>s.trim().replace(/([+−–—-])\s*[iIl|]\s*(?=₹\s*\d)/g,'$1 ')).filter(Boolean)
 if(receipt)return receiptRows(lines)
 const taggedRows=tagged(lines)
 const generic=paymentRows(lines)
 if(taggedRows.length&&!/failed|unsuccessful|pending|declined|cancelled|reversed|processing|balance|transaction id|ref no/i.test(text)&&lines.some(l=>scanCategory(l))&&!/\b(?:paid to|sent to|received from|upi\/|credited to|debited from)\b/i.test(text)&&taggedRows.length>=generic.length)return taggedRows.filter(r=>r.amount<10000000).map(r=>({...r,check:r.amount>=10000}))
 return generic
}
function reviewPhoto(){
 const raw=$('ocrText').value,mode=$('scanMode').selectedIndex
 const receipt=mode===0||mode===2&&looksLikeBill(raw)
 const rows=parseLines(raw,receipt)
 $('review').innerHTML=''
 $('scanStatus').textContent=rows.length?(receipt?rows[0].evidence:rows.length+' found · Check before saving'):'No reliable amount found. Try a closer photo or enter it manually.'
 $('scanTools').hidden=!!rows.length
 $('again').hidden=!rows.length
 $('manual').open=false
 if(!rows.length){
 const manual=document.createElement('button')
 manual.type='button';manual.className='primary';manual.textContent='Enter manually'
 manual.onclick=()=>{panel.close();if(!box.open)entry()}
 $('review').append(manual)
 return
 }
 const seen=new Set()
 const cards=rows.map((x,i)=>{
 const d=x.date||'',k=[d,x.amount,x.inc,x.note].join('/')
 const dup=x.check||!d||seen.has(k)||state.items.some(y=>y.date===d&&y.inc===x.inc&&y.amount===Math.round(x.amount*100))
 seen.add(k)
 return '<div class=draft><input aria-label="Include entry '+(i+1)+'" type=checkbox '+(dup?'':'checked')+'><details><summary></summary><label>Note<input value="'+esc(x.note)+'"></label><div class=scanPair><label>Amount<input type=number step=.01 min=.01 max=999999999 required value="'+x.amount+'"></label><label>Type<select><option>Expense</option><option '+(x.inc?'selected':'')+'>Income</option></select></label></div><label>Date<input type=date required value="'+esc(d)+'"></label><label>Category<select>'+categoryOptions(unique([x.cat,...catsAll(),...scanCategories]))+'</select></label></details></div>'
 }).join('')
 $('review').innerHTML='<form id=importForm><label>Wallet<select id=scanWallet>'+options(wallets())+'</select></label>'+cards+'<button class=primary>Save selected</button></form>'
 $('scanWallet').value=walletFilter||'Cash Wallet'
 function updateSelection(){
 let count=0,total=0
 for(const row of panel.querySelectorAll('.draft')){
 const [included,,amount,type]=row.querySelectorAll('input,select')
 if(!included.checked)continue
 count++
 total+=(type.selectedIndex?1:-1)*Math.round(amount.value*100)
 }
 const submit=$('importForm').querySelector('button.primary')
 submit.disabled=!count
 submit.textContent=count?'Save '+count+' · '+(total>0?'+':'')+fmt(total):'Select payments'
 }
 $('importForm').addEventListener('input',updateSelection)
 updateSelection()
 panel.querySelectorAll('.draft').forEach((el,i)=>{
 const [check,note,amount,type,date,cat]=el.querySelectorAll('input,select')
 const duplicate=!rows[i].check&&!check.checked&&!!rows[i].date
 const refresh=()=>{
 const inc=type.selectedIndex===1
 el.querySelector('summary').innerHTML='<span><b>'+esc(categoryText(cat.value))+'</b><small>'+esc(note.value)+'</small></span><span class="'+(inc?'positive':'negative')+'">'+(inc?'+':'−')+fmt(Math.round(amount.value*100))+'<small>'+(duplicate?'Possible duplicate':rows[i].check&&!check.checked?'Check amount':date.value?shortDate(date.value):'Set date')+'</small></span>'
 el.querySelector('details').style.opacity=check.checked?'1':'.55'
 for(const input of [note,amount,type,date,cat])input.disabled=!check.checked
 }
 check.onchange=()=>{if(check.checked&&(!date.value||rows[i].check)){el.querySelector('details').open=true;(!date.value?date:amount).focus()}}
 el.oninput=refresh;refresh()
 })
 $('importForm').onsubmit=e=>{
 e.preventDefault()
 const items=[]
 for(const el of panel.querySelectorAll('.draft')){
 const [check,note,amount,type,date,cat]=el.querySelectorAll('input,select')
 if(check.checked)items.push({date:date.value,amount:Math.round(amount.value*100),cat:cat.value,note:note.value.trim(),wallet:$('scanWallet').value,inc:type.selectedIndex===1})
 }
 if(!items.length)return alert('Select at least one entry.')
 state.items.unshift(...items);period=items[0].date.slice(0,7);filter='All';walletFilter=$('scanWallet').value===walletFilter?walletFilter:''
 panel.close();save()
 }
}
