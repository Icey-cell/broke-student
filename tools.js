const panel=document.createElement('dialog')
panel.id='panel'
document.body.append(panel)
const glide={duration:330,easing:'cubic-bezier(.2,.78,.22,1)'}
function displayPanel(title,body){
 panel.innerHTML='<h2>'+esc(title)+'<button aria-label="Close" onclick="panel.close()">×</button></h2>'+body
 if(!panel.open){
 panel.showModal()
 if(!reduced.matches){
 const from=desktop.matches?'translateY(16px) scale(.96)':'translateY(68px) scale(.986)'
 panel.animate([{opacity:0,transform:from},{opacity:1,transform:'translateY(0) scale(1)'}],glide)
 for(const child of panel.children)child.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{...glide,duration:270,delay:48,fill:'backwards'})
 }
 }
 panel.scrollTop=0
}
function shortcuts(){
 const paths=['M4 5h16v16H4zM8 3v5m8-5v5M4 11h16','M3 19V5m0 14h18M7 14l5-6 4 4 5-7','M12 3a9 9 0 1 0 .01 0M12 8a4 4 0 1 0 .01 0M12 12l9-9','M5 4h14v16H5zM10 9l5 3-5 3z']
 return '<div id=shortcuts>'+['Calendar','Insights','Goals','Recap'].map((name,i)=>'<button onclick="'+['calendarView','insights','goalList','recap'][i]+'()"><svg viewBox="0 0 24 24" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+paths[i]+'"/></svg>'+name+'</button>').join('')+'</div>'
}
const scoped=()=>state.items.filter(x=>!x.pair&&(!walletFilter||wallet(x)===walletFilter))
const monthlyRows=(m=period)=>scoped().filter(x=>x.date.startsWith(m)&&x.date<=today())
const periodCaption=()=>'<small>'+esc(month.textContent)+' · '+esc(walletFilter||'All wallets')+'</small>'
const flows=rows=>[sum(rows.filter(x=>x.inc)),sum(rows.filter(x=>!x.inc))]
const flowText=rows=>{const [a,b]=flows(rows);return '<div class=between><b class=positive>+ '+fmt(a)+'</b><b class=negative>− '+fmt(b)+'</b></div>'}
function calendarView(day){
 const first=new Date(period+'-01T12:00')
 const len=new Date(first.getFullYear(),first.getMonth()+1,0).getDate()
 const rows=scoped().filter(x=>x.date.startsWith(period))
 const daily=d=>rows.filter(x=>+x.date.slice(-2)===d)
 day=day||(+today().slice(-2)*(today().startsWith(period))||1)
 const compact=n=>new Intl.NumberFormat('en-IN',{notation:'compact',maximumFractionDigits:1}).format(n/100)
 let grid=['M','T','W','T','F','S','S'].map(x=>'<small>'+x+'</small>').join('')+'<span></span>'.repeat((first.getDay()+6)%7)
 for(let d=1;d<=len;d++){
 const [a,b]=flows(daily(d))
 grid+='<button class="day '+(day===d?'chosen':'')+'" aria-pressed="'+(day===d)+'" onclick="calendarView('+d+')">'+d+'<small class=positive>'+(a?'+'+compact(a):'')+'</small><small class=negative>'+(b?'−'+compact(b):'')+'</small></button>'
 }
 displayPanel('Calendar','<div class=between><button aria-label="Previous month" onclick="move(-1);calendarView()">‹</button>'+periodCaption()+'<button aria-label="Next month" '+(period>=currentMonth()?'disabled':'')+' onclick="move(1);calendarView()">›</button></div><div class=days>'+grid+'</div><b>'+shortDate(period+'-'+String(day).padStart(2,'0'))+'</b>'+flowText(daily(day))+(daily(day).map(x=>'<button class=row onclick="panel.close();entry('+state.items.indexOf(x)+')"><span>'+esc(x.note||categoryText(x.cat))+'</span>'+(x.inc?'+':'−')+fmt(x.amount)+'</button>').join('')||'<p>No income or expenses recorded.</p>'))
}
function spending(rows){
 const grouped=new Map()
 for(const x of rows)if(!x.inc)grouped.set(x.cat,(grouped.get(x.cat)||0)+x.amount)
 return [...grouped].sort((a,b)=>b[1]-a[1])
}
function forecast(){
 const all=state.items.filter(x=>x.date<=today()&&(!walletFilter||wallet(x)===walletFilter))
 const balance=startingTotal(today().slice(0,7))+net(all),expenses=all.filter(x=>!x.inc&&!x.pair).sort((a,b)=>a.date.localeCompare(b.date))
 if(!all.length)return 'Add transactions to start your forecast.'
 if(balance<=0)return 'Your recorded balance is already at or below zero.'
 if(!expenses.length)return 'No spending recorded yet.'
 const days=Math.min(30,1+(Date.parse(today())-Date.parse(expenses[0].date))/86400000)
 const recent=expenses.filter(x=>Date.parse(today())-Date.parse(x.date)<30*86400000)
 if(days<7||new Set(recent.map(x=>x.date)).size<2)return 'Record spending on at least two days over a week for an estimate.'
 const rate=sum(recent)/days,remaining=Math.ceil(balance/rate),end=now()
 end.setDate(end.getDate()+remaining)
 return (remaining>365?'Your balance could last over a year.':'You could reach zero by <b>'+end.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})+'</b>.')+'<p>Based on '+fmt(balance)+' available and '+fmt(Math.round(rate))+'/day over '+days+' days. Assumes no new income and steady spending.</p>'
}
// All amounts remain in minor units, including the daily and category series.
function expenseSeries(rows,key,limit){
 const [year,month]=key.split('-').map(Number)
 const days=Math.min(new Date(year,month,0).getDate(),limit)
 const daily=Array(days+1).fill(0),cats=new Map()
 let count=0,records=0
 for(const x of rows){
 if(!x.date.startsWith(key)||+x.date.slice(-2)>days)continue
 records++
 if(x.inc)continue
 count++
 const day=+x.date.slice(-2)
 daily[day]+=x.amount
 cats.set(x.cat,(cats.get(x.cat)||0)+x.amount)
 }
 const cumulative=daily.slice()
 for(let i=1;i<=days;i++)cumulative[i]+=cumulative[i-1]
 return {key,days,daily,cumulative,total:cumulative[days],count,records,cats,
 name:new Date(key+'-01T12:00').toLocaleDateString('en-US',{month:'short',year:'numeric'})}
}
function expenseChange(base,value){
 if(base===value)return 'Unchanged'
 if(!base)return 'New'
 const n=Math.abs(value-base)*100/base
 const pct=n<.1?'&lt;0.1':n<100&&n>=99.95?'&gt;99.9':String(+n.toFixed(1))
 return pct+'% '+(value>base?'more':'less')
}
function insights(){
 displayPanel('Insights','<div class=tile><b>Broke prediction</b><p>'+forecast()+'</p></div>')
}
function compareMonths(){
 const current=today().slice(0,7),date=today(),day=+date.slice(-2)
 const rows=scoped().filter(x=>x.date<=date)
 const available=new Set(rows.map(x=>x.date.slice(0,7)))
 const dates=[...available].sort()
 let second=available.has(period)?period:dates.at(-1)||(period>current?current:period)
 const prev=new Date(second+'-01T12:00')
 prev.setMonth(prev.getMonth()-1)
 let first=dates.filter(k=>k<second).at(-1)||dates.find(k=>k!==second)||iso(prev).slice(0,7)
 let matched=true
 displayPanel('Compare months','<div id="compare"><div id="cmpSelect"></div><div id="cmpResults"></div></div>')
 const chooser=$('cmpSelect'),results=$('cmpResults')
 const chevron='<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 6l5 5 5-5"/></svg>'
 const swap='<svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="M3 8h17l-4-4M21 16H4l4 4"/></svg>'
 const dot=i=>'<i class="cmpDot cmp'+i+'"></i>'
 function openPicker(i){
 const key=i?second:first
 let year=+key.slice(0,4)
 const picker=document.createElement('dialog')
 picker.id='cmpPicker'
 picker.setAttribute('aria-label',i?'Select comparison month':'Select baseline month')
 panel.append(picker)
 picker.innerHTML='<div class="cmpYear"><button aria-label="Previous year">‹</button><strong></strong><button aria-label="Next year">›</button></div><div class="cmpGrid"></div><div class="cmpFoot"><small>● Recorded activity</small><button>Cancel</button></div>'
 const [back,next,cancel]=picker.querySelectorAll('button')
 function grid(){
 picker.querySelector('strong').textContent=year
 back.disabled=year<=1000
 next.disabled=year>=+current.slice(0,4)
 picker.querySelector('.cmpGrid').innerHTML=Array.from({length:12},(_,j)=>{
 const month=year+'-'+String(j+1).padStart(2,'0')
 const name=new Date(month+'-01T12:00').toLocaleDateString('en-US',{month:'short'})
 return '<button data-key="'+month+'" aria-pressed="'+(month===key)+'" '+(month>current?'disabled ':'')+'class="'+(available.has(month)?'recorded':'')+'">'+name+'</button>'
 }).join('')
 }
 back.onclick=()=>{year--;grid()}
 next.onclick=()=>{year++;grid()}
 let closing=false
 function dismiss(choose){
 if(closing)return
 closing=true
 const done=()=>{
 picker.close()
 if(choose&&picker.isConnected)choose()
 }
 if(reduced.matches)done()
 else picker.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(5px) scale(.985)'}],{duration:120,easing:'ease-out'}).onfinish=done
 }
 cancel.onclick=()=>dismiss()
 picker.oncancel=e=>{e.preventDefault();dismiss()}
 picker.onclick=e=>{
 const chosen=e.target.dataset.key
 if(!chosen){
 if(e.target===picker){const r=picker.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss()}
 return
 }
 dismiss(()=>{
 if(chosen===key)return
 if(chosen===(i?first:second))[first,second]=[second,first]
 else if(i)second=chosen
 else first=chosen
 update('cmpMonth'+i)
 })
 }
 picker.onclose=()=>picker.remove()
 grid()
 picker.showModal()
 if(!reduced.matches)picker.animate([{opacity:0,transform:'translateY(10px) scale(.98)'},{opacity:1,transform:'none'}],{...glide,duration:210})
 }
 function update(focus){
 const oldTop=panel.getBoundingClientRect().top
 const ongoing=first===current||second===current
 const cutoff=ongoing&&matched?Math.min(day,...[first,second].map(k=>new Date(+k.slice(0,4),+k.slice(5),0).getDate())):31
 const limit=k=>k===current?Math.min(day,cutoff):cutoff
 const pair=[first,second].map(k=>expenseSeries(rows,k,limit(k)))
 const [a,b]=pair
 const sameYear=first.slice(0,4)===second.slice(0,4)
 const names=pair.map(s=>sameYear?s.name.split(' ')[0]:s.name)
 const button=(s,i)=>'<button class="cmpChoose" id="cmpMonth'+i+'" aria-haspopup="dialog" aria-label="'+(i?'Comparison':'Baseline')+' month, '+s.name+'"><span>'+dot(i)+s.name+chevron+'</span><strong>'+(s.records?fmt(s.total):'—')+'</strong></button>'
 const days=Math.max(a.days,b.days)
 const controls=ongoing?'<label><input id="cmpMatch" type="checkbox" '+(matched?'checked':'')+'>Same days'+(matched?(cutoff===1?' · Day 1':' · 1–'+cutoff):'')+'</label>':'<small>Full months</small>'
 chooser.innerHTML='<div class="cmpScope"><small>'+esc(walletFilter||'All wallets')+'</small>'+controls+'</div><div class="cmpChoices">'+button(a,0)+'<button id="cmpSwap" aria-label="Swap months">'+swap+'</button>'+button(b,1)+'</div>'
 for(let i=0;i<2;i++)$('cmpMonth'+i).onclick=()=>openPicker(i)
 $('cmpSwap').onclick=()=>{[first,second]=[second,first];update('cmpSwap')}
 if(ongoing)$('cmpMatch').onchange=e=>{matched=e.target.checked;update('cmpMatch')}
 if(focus)$(focus)?.focus({preventScroll:true})
 const diff=b.total-a.total
 const missing=pair.filter(x=>!x.records)
 let title
 if(missing.length)title='No records for '+missing.map(s=>s.name).join(' or ')+'.'
 else if(!a.total&&!b.total)title='No expenses in either month.'
 else if(!diff)title='You spent the same amount in both months.'
 else if(!a.total)title='You spent <em>'+fmt(b.total)+'</em> in '+names[1]+' and '+fmt(0)+' in '+names[0]+'.'
 else title='You spent <em>'+expenseChange(a.total,b.total)+'</em> in '+names[1]+' than in '+names[0]+'.'
 let sub=''
 if(missing.length)sub=ongoing&&matched&&missing.some(s=>available.has(s.key))?'Turn off Same days to see later expenses.':available.size<2?'Record activity in two months to compare expenses.':'Choose two months marked with a dot.'
 if(ongoing&&!matched)sub+=(sub?' · ':'')+pair.find(x=>x.key===current).name+' through day '+day
 let html='<div class="cmpIntro" aria-live="polite"><div>'+title+'</div>'+(sub?'<small>'+sub+'</small>':'')+'</div>'
 if((a.total||b.total)&&!missing.length){
 const max=Math.max(a.total,b.total)
 const peak=Math.max(...b.daily)
 const topDay=b.daily.indexOf(peak)
 const note=peak?'<p>Biggest spending day in '+names[1]+' · <strong>'+topDay+' '+names[1]+', '+fmt(peak)+'</strong></p>':''
 const line=(s,i)=>{
 const points=s.cumulative.map((v,d)=>[(d/days*600).toFixed(2),(160-v/max*150).toFixed(2)])
 const path='M'+points.map(p=>p.join(',')).join(' L')
 return '<g class="cmp'+i+'"><defs><linearGradient id="cmpFade'+i+'" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".14"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="'+path+' V160 H0Z" fill="url(#cmpFade'+i+')"/><path d="'+path+'" stroke="currentColor" stroke-width="2.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" fill="none" '+(!i?'stroke-dasharray="5 5"':'')+'/></g>'
 }
 const ticks=[...new Set([1,Math.round(days/4),Math.round(days/2),Math.round(days*3/4),days])].filter(n=>n>0)
 const labels=ticks.map(n=>'<span style="left:'+n/days*100+'%">'+n+'</span>').join('')
 html+='<div class="cmpChart"><h3>Cumulative spending</h3><div class="cmpPlot"><div class="cmpAxis">'+[max,Math.round(max/2),0].map(n=>'<small>'+fmt(n)+'</small>').join('')+'</div><div id="cmpGraph" tabindex="0" role="slider" aria-label="Expenses by day" aria-valuemin="1" aria-valuemax="'+days+'" aria-valuenow="'+days+'"><svg preserveAspectRatio="none" viewBox="0 0 600 160" aria-hidden="true"><path d="M0 10H600M0 85H600M0 160H600" fill="none" stroke="var(--line)" stroke-dasharray="4 5" vector-effect="non-scaling-stroke"/><g class="cmpLines">'+pair.map(line).join('')+'</g></svg><div class="cmpTicks">'+labels+'</div><div id="cmpGuide" hidden></div><div id="cmpTip" hidden></div></div></div>'+note+'</div>'
 const groups=unique([...a.cats.keys(),...b.cats.keys()]).map(key=>{
 const x=a.cats.get(key)||0,y=b.cats.get(key)||0
 return {key,x,y,delta:y-x}
 }).sort((u,v)=>v.y-u.y||v.x-u.x)
 const largest=groups.reduce((u,v)=>Math.abs(v.delta)>Math.abs(u.delta)?v:u)
 const highest=groups.reduce((peak,g)=>Math.max(peak,g.x,g.y),0)
 const bar=(n,i)=>'<div class="cmpBar cmp'+i+'"><div><i style="width:'+n*100/highest+'%"></i></div><span>'+dot(i)+fmt(n)+'</span></div>'
 html+='<div class="cmpCategories"><div class="cmpHeading"><h3>By category</h3><small>'+dot(0)+names[0]+' '+dot(1)+names[1]+'</small></div>'+groups.map(({key,x,y})=>'<div class="cmpRow"><div class="cmpHeading"><strong>'+esc(categoryText(key))+'</strong><small>'+expenseChange(x,y)+'</small></div>'+bar(x,0)+bar(y,1)+'</div>').join('')+(largest.delta&&groups.length>1?'<p>The biggest change was in <strong>'+esc(largest.key)+'</strong>, '+(largest.delta>0?'up':'down')+' <strong>'+fmt(Math.abs(largest.delta))+'</strong>.</p>':'')+'</div>'
 }
 results.innerHTML=html
 if($('cmpGraph'))bindCompare(pair,days,Math.max(a.total,b.total))
 if(!reduced.matches){
 if(focus){
 const shift=oldTop-panel.getBoundingClientRect().top
 if(Math.abs(shift)>2)panel.animate([{transform:'translateY('+shift+'px)'},{transform:'none'}],{...glide,duration:260})
 }
 if(focus)results.animate([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{...glide,duration:210})
 const timing={...glide,duration:370,delay:focus?0:85,fill:'backwards'}
 results.querySelector('.cmpLines')?.animate([{clipPath:'inset(-5% 100% -5% -5%)'},{clipPath:'inset(-5% -5% -5% -5%)'}],timing)
 for(const bar of results.querySelectorAll('.cmpBar div i'))bar.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],timing)
 }
 }
 update()
}
function bindCompare(pair,days,max){
 const graph=$('cmpGraph'),guide=$('cmpGuide'),tip=$('cmpTip')
 let selected=days
 function show(d,visible=true){
 selected=Math.max(1,Math.min(days,d))
 const point=selected/days*100
 guide.style.left=point+'%'
 const values=pair.map(s=>s.cumulative[selected])
 guide.innerHTML=values.map((v,i)=>v==null?'':'<i class="cmpDot cmp'+i+'" style="top:'+(100-v/max*93.75)+'%"></i>').join('')
 const amounts=values.map((v,i)=>pair[i].name+' · '+(v==null?'—':fmt(v)))
 tip.innerHTML='<strong>Day '+selected+'</strong>'+amounts.map((x,i)=>'<div><i class="cmpDot cmp'+i+'"></i>'+x+'</div>').join('')
 graph.setAttribute('aria-valuenow',selected)
 graph.setAttribute('aria-valuetext','Day '+selected+', '+amounts.join(', '))
 guide.hidden=tip.hidden=!visible
 tip.style[point>50?'right':'left']='4px'
 tip.style[point>50?'left':'right']='auto'
 }
 const hide=()=>{guide.hidden=tip.hidden=true}
 const scrub=e=>{
 const rect=graph.getBoundingClientRect()
 const d=Math.round(days*(e.clientX-rect.left)/rect.width)
 if(d!==selected||tip.hidden)show(d)
 }
 graph.onpointerdown=scrub
 graph.onpointermove=scrub
 graph.onpointerleave=e=>{if(e.pointerType==='mouse')hide()}
 graph.onpointercancel=graph.onblur=hide
 graph.onfocus=()=>show(selected)
 graph.onkeydown=e=>{
 const target={ArrowLeft:selected-1,ArrowRight:selected+1,ArrowUp:selected+1,ArrowDown:selected-1,Home:1,End:days}[e.key]
 if(typeof target==='number'){e.preventDefault();show(target)}
 }
 show(days,false)
}
function goalProgress(g){
 const deposits=g.id?state.items.filter(x=>x.goalId===g.id&&!x.inc&&!x.pair&&x.date<=today()):[]
 const added=sum(deposits),saved=(g.saved||0)+added,left=g.target-saved
 let estimate='Add savings to see your estimated time to goal.'
 if(left<=0)estimate='Goal reached!'
 else if(added){
 const first=deposits.reduce((d,x)=>x.date<d?x.date:d,today())
 const days=1+(Date.parse(today())-Date.parse(first))/86400000
 const eta=Math.ceil(left*days/added)
 estimate='At this rate, about '+eta+' more day'+(eta===1?'':'s')+'.<br>Based on '+fmt(Math.round(added/days))+'/day over '+days+' day'+(days===1?'':'s')+'.'
 }
 return {saved,left,estimate}
}
function goalList(){
 displayPanel('Savings goals','<p>Each new contribution counts as a Savings expense in the wallet you choose.</p>'+(state.goals||[]).map((g,i)=>{
 const {saved,left,estimate}=goalProgress(g)
 return '<div class=tile><div class=between><b>'+esc(g.name)+'</b><button onclick="goalForm('+i+')">Edit</button></div><progress max="'+g.target+'" value="'+saved+'"></progress><div class=between>'+fmt(saved)+' / '+fmt(g.target)+'<small>'+(left>0?fmt(left)+' left':'✓')+'</small></div><small style="display:block">'+estimate+'</small><button class=primary onclick="goalForm('+i+',true)">＋ Add savings</button></div>'
 }).join('')+'<button class=primary onclick="goalForm()">＋ New goal</button>')
}
function goalForm(i,add=false){
 const g=state.goals?.[i]
 const details='<label>Goal name<input required maxlength=60 id=goalName value="'+esc(g?.name||'')+'" placeholder="MacBook"></label><label>Target ('+state.currency+')<input id=goalTarget type=number inputmode=decimal min=.01 max=999999999 step=.01 required value="'+(g?g.target/100:'')+'"></label>'
 const deposit='<label>'+(add?'Amount to add':'First contribution')+' ('+state.currency+')<input type=number inputmode=decimal id=goalSaved min="'+(add?'.01':'0')+'" step=.01 required max=999999999 value="'+(add?'':'0')+'"></label><label>From wallet<select id=goalWallet>'+options(unique([...wallets(),'Bank Wallet','UPI Wallet']))+'<option value="">＋ Add another wallet</option></select></label><label id=customWalletLabel style="display:none">Wallet name<input id=goalWalletName maxlength=60 placeholder="e.g. SBI"></label><small>Wallets are tracked manually. Records an expense today, '+shortDate(today())+'.</small>'
 displayPanel(add?'Add savings':g?'Edit goal':'New goal','<form id=goalFormEl>'+(add?'<b>'+esc(g.name)+'</b>':details)+(add||!g?deposit:'<p>Edit individual contributions in Transactions.'+(g.saved?' Includes '+fmt(g.saved)+' saved before expense tracking.':'')+'</p>')+'<button class=primary>Save</button></form><div class=between><button onclick="goalList()">Back</button>'+(g&&!add?'<button class=negative id=removeGoal>Delete goal</button>':'')+'</div>')
 const picker=$('goalWallet'),custom=$('goalWalletName')
 if(picker){
 picker.value=walletFilter||g?.preferredWallet||'Cash Wallet'
 picker.onchange=()=>{
 $('customWalletLabel').style.display=picker.value?'none':'grid'
 custom.required=!picker.value
 custom.disabled=!!picker.value
 if(!picker.value)custom.focus()
 }
 custom.oninput=()=>custom.setCustomValidity('')
 }
 $('goalFormEl').onsubmit=e=>{
 e.preventDefault()
 const selected=picker&&(picker.value||custom.value.trim())
 if(picker&&!selected){custom.setCustomValidity('Enter a wallet name');custom.reportValidity();return}
 const source=selected&&(wallets().find(w=>w.toLowerCase()===selected.toLowerCase())||selected)
 const goal=g||{saved:0}
 if(!add){
 const name=$('goalName').value.trim()
 if(!name)return $('goalName').focus()
 goal.name=name
 goal.target=Math.round($('goalTarget').value*100)
 if(!g)(state.goals??=[]).push(goal)
 }
 if(source)goal.preferredWallet=source
 if(source&&!wallets().includes(source))(state.wallets??=[]).push(source)
 const amount=Math.round(Number($('goalSaved')?.value||0)*100)
 if(amount){
 goal.id??=crypto.randomUUID()
 const item={amount,inc:false,date:today(),cat:'Savings',note:goal.name,wallet:source,goalId:goal.id}
 state.items.unshift(item)
 period=today().slice(0,7)
 if(walletFilter)walletFilter=item.wallet
 filter='All'
 }
 save();goalList()
 }
 if($('removeGoal'))$('removeGoal').onclick=()=>{if(confirm('Delete this goal? Recorded savings expenses will remain in Transactions.')){state.goals.splice(i,1);save();goalList()}}
}
function recap(i=0,offset=0){
 const previous=panel.open?panel.querySelector('.story'):null
 const rows=monthlyRows(),[a,b]=flows(rows),top=spending(rows)[0]
 if(!rows.length)return displayPanel('Monthly recap',periodCaption()+'<p>No activity recorded for this month yet.</p>')
 const days=new Set(rows.map(x=>x.date)).size
 const incomeCount=rows.filter(x=>x.inc).length,expenseCount=rows.length-incomeCount
 const cards=[
 ['Transactions',String(rows.length),days+' active '+(days===1?'day':'days'),'green','M4 7h16M4 12h10M4 17h13'],
 ['Income',fmt(a),incomeCount+(incomeCount===1?' incoming payment':' incoming payments'),'green','M18 6 6 18M6 7v11h11'],
 ['Expenses',fmt(b),expenseCount+(expenseCount===1?' outgoing payment':' outgoing payments'),'red','M6 18 18 6M7 6h11v11']
 ]
 if(top)cards.push(['Top category',categoryText(top[0]),fmt(top[1])+' · '+Math.round(top[1]*100/b)+'% of expenses','ink','M10 3a9 9 0 1 0 11 11H10ZM14 3v7h7a9 9 0 0 0-7-7Z'])
 cards.push(['Net cash flow',fmt(a-b),a>b?'Income exceeded expenses.':a===b?'Income matched expenses.':'Expenses exceeded income.',a<b?'red':'green','M4 8h16l-4-4M20 16H4l4 4'])
 const [label,value,copy,tone,path]=cards[i]
 const steps=cards.map((_,j)=>'<i class="'+(j<=i?'seen':'')+'"></i>').join('')
 displayPanel('Monthly recap',periodCaption()+'<div class=recapSteps>'+steps+'</div><div class=story style="--tone:var(--'+tone+')" aria-live="polite"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg><b>'+label+'</b><strong>'+esc(value)+'</strong><small>'+copy+'</small></div><div class="between recapNav"><button '+(!i?'disabled':'')+' onclick="recap('+(i-1)+')">‹ Back</button><small>'+(i+1)+' / '+cards.length+'</small><button onclick="'+(i===cards.length-1?'panel.close()':'recap('+(i+1)+')')+'">'+(i===cards.length-1?'Done':'Next ›')+'</button></div>')
 const card=panel.querySelector('.story')
 card.dataset.index=i
 const track=document.createElement('div')
 track.className='storyTrack'
 card.before(track);track.append(card)
 const dir=previous?Math.sign(i-Number(previous.dataset.index)):0
 const width=track.clientWidth
 if(!reduced.matches){
 if(previous&&dir){
 const from=previous.style.transform||'translateX(0)'
 previous.style.cssText+=';position:absolute;inset:0;pointer-events:none'
 track.append(previous)
 previous.animate([{transform:from,opacity:1},{transform:'translateX('+(-dir*width)+'px)',opacity:.25}],glide).onfinish=()=>previous.remove()
 card.animate([{transform:'translateX('+(dir*width+offset)+'px)'},{transform:'translateX(0)'}],glide)
 }
 card.querySelector('strong').animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{...glide,delay:65,fill:'backwards'})
 }
 let start
 function settle(e){
 if(!start||(e.pointerId!=null&&start.id!==e.pointerId))return
 const {x,y,id}=start
 start=null
 window.removeEventListener('blur',settle)
 window.removeEventListener('pointerup',settle,true)
 panel.removeEventListener('close',settle)
 if(card.hasPointerCapture(id))card.releasePointerCapture(id)
 const dx=e.clientX-x,dy=e.clientY-y,next=i-Math.sign(dx)
 if(card.isConnected&&panel.open&&e.type==='pointerup'&&Math.abs(dx)>Math.max(36,Math.abs(dy)*1.2)&&next>=0&&next<cards.length){
 return recap(next,Math.max(-width,Math.min(width,dx*.68)))
 }
 const from=card.style.transform
 card.style.transform=''
 if(!reduced.matches&&from&&card.isConnected)card.animate([{transform:from},{transform:'none'}],glide)
 }
 card.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0||start)return
 card.setPointerCapture(e.pointerId)
 start={x:e.clientX,y:e.clientY,id:e.pointerId}
 window.addEventListener('blur',settle)
 window.addEventListener('pointerup',settle,true)
 panel.addEventListener('close',settle)
 }
 card.onpointermove=e=>{
 if(start?.id!==e.pointerId)return
 if(e.pointerType==='mouse'&&!(e.buttons&1))return settle(e)
 if(reduced.matches)return
 let dx=e.clientX-start.x
 if((i===0&&dx>0)||(i===cards.length-1&&dx<0))dx*=.16
 card.style.transform='translateX('+Math.max(-width*.78,Math.min(width*.78,dx*.68))+'px)'
 }
 card.onlostpointercapture=card.onpointercancel=settle
 card.ondragstart=()=>false
}
let dragRow
function resetSwipe(){
 document.querySelectorAll('#rows .swipe').forEach(x=>{x.parentElement.querySelector('.row').style.transform='';x.remove()})
}
document.addEventListener('pointerdown',e=>{
 if(e.target.closest('.swipe'))return
 resetSwipe()
 const row=e.target.closest('#rows button.row')
 if(!row||selecting||!e.isPrimary||e.pointerType==='mouse')return
 dragRow={row,x:e.clientX,y:e.clientY,id:e.pointerId}
 row.setPointerCapture(e.pointerId)
})
document.addEventListener('pointermove',e=>{
 if(dragRow?.id!==e.pointerId)return
 const {row,x,y}=dragRow,dx=e.clientX-x
 if(Math.abs(e.clientY-y)>Math.abs(dx)&&!dragRow.active){dragRow=null;return}
 if(Math.abs(dx)>12)dragRow.active=true
 if(dragRow.active)row.style.transform='translateX('+Math.max(-130,Math.min(75,dx))+'px)'
})
function endSwipe(e){
 if(dragRow?.id!==e.pointerId)return
 const {row,x,active}=dragRow
 dragRow=null
 row.style.transform=''
 if(!active||e.type==='pointercancel')return
 const dx=e.clientX-x
 const stop=ev=>{ev.preventDefault();ev.stopImmediatePropagation()}
 row.addEventListener('click',stop,{once:true,capture:true})
 setTimeout(()=>row.removeEventListener('click',stop,true),350)
 if(dx>48)return entry(Number(row.dataset.idx))
 if(dx>=-48)return
 row.style.transform='translateX(-130px)'
 row.insertAdjacentHTML('afterend','<div class=swipe><button>Edit</button><button>Delete</button></div>')
 const actions=row.nextElementSibling
 actions.onpointerup=ev=>{if(ev.pointerType==="touch"&&ev.target.matches("button"))ev.target.click()}
 actions.firstElementChild.onclick=()=>{resetSwipe();entry(Number(row.dataset.idx))}
 actions.lastElementChild.onclick=()=>{resetSwipe();removeTransaction(Number(row.dataset.idx))}
}
document.addEventListener('pointerup',endSwipe)
document.addEventListener('pointercancel',endSwipe)
let installEvent
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e})
async function installApp(){
 if(installEvent){const event=installEvent;installEvent=null;await event.prompt();return}
 displayPanel('Install Broke Student','<p><b>iPhone or iPad</b><br>Open in Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown, then tap Add.</p><p><b>Android or desktop</b><br>In Chrome or Edge, open the browser menu and choose Install app or Add to Home screen if available.</p><p>Internet access is required. Guest data stays in its original browser and may be separate in the installed app.</p>')
}
