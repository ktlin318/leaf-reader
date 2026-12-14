import {sealedInfo,lockedCard,receive} from './sealed.mjs'
import {chooseBook} from './import.mjs'
import {openChapters} from './chapters.mjs'
import {annotations,paint,selection,search,backup} from './notes.mjs'
import {epub} from './epub.mjs'
import {el,render} from './render.mjs'
import {group,button,icon,toast,report,sheet,close,dialog} from './ui.mjs'
import {get,put,collect,checkCatalog,download,images,remove} from './storage.mjs'
import {capture,restore,locate} from './position.mjs'

const header=document.querySelector('header'),main=document.querySelector('main')
const books=new Map(),historyMap=new Map(),urls=new Map(),jobs=new Map()
let rows=[],syncTime=0,view='home',filter='',localOnly=false,current,reader,saveTimer,ready=false
const defaults={theme:'light',size:19,line:1.95,margin:24,spacing:0,paragraph:1.15,auto:false}
let prefs={...defaults}
try{Object.assign(prefs,JSON.parse(localStorage.getItem('leaf-style')))}catch{}
function style(){
 const root=document.documentElement
 appearance.apply(prefs)
 for(const k of ['size','line','margin','spacing','paragraph'])root.style.setProperty('--'+k,prefs[k]+(k==='line'?'':k==='paragraph'?'em':'px'))
}
style()
function allRows(){
 const list=new Map(rows.map(row=>[row.id,row]))
 for(const b of books.values())if(b.row.imported||!list.has(b.id))list.set(b.id,b.row)
 return [...list.values()]
}
let sealed=null,updating=false
const privateBook=()=>sealed&&[...books.values()].find(b=>b.access?.keyId===sealed.keyId)
async function loadPrivate(info,key,signal,progress,manual){
 if(updating)throw Error('書籍更新中')
 if(!ready){
   if(!navigator.serviceWorker)throw Error('此環境無法離線使用')
   await Promise.race([navigator.serviceWorker.ready.then(()=>ready=true),new Promise(ok=>setTimeout(ok,5000))])
   if(!ready)throw Error('離線環境尚未就緒，請稍後再試')
 }
 updating=true
 try{
   const book=await receive(info,key,signal,progress)
   await loadMedia(book)
   books.set(book.id,book)
   if(manual&&!signal.aborted){filter='';localOnly=false;close()}
   if(view==='home'&&!dialog.open)home()
   toast('已下載《'+book.meta.title+'》 '+book.meta.chapters.length+' 章')
 }finally{updating=false}
}
function importBook(){
 if(!ready)return toast('離線環境尚未就緒，請連網重新開啟閱讀器')
 chooseBook(async book=>{
   await loadMedia(book)
   books.set(book.id,book);filter='';localOnly=false;home()
 })
}
const saved=id=>books.get(id)&&urls.has(id)
const record=id=>historyMap.get(id)?.mark
const state=id=>jobs.has(id)?'下載中':saved(id)?'已下載':books.has(id)?'需修復':'未下載'
const bytes=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB'
const back=(fn,label='返回書架')=>button(label,fn,'icon','back')
const title=t=>el('strong','grow truncate',t)
function leave(){
 document.body.classList.remove('immersive')
 if(reader){save();reader.retired?.forEach(src=>URL.revokeObjectURL(src));reader=null;document.onselectionchange=null}
 close();scrollTo(0,0)
}
function save(){
 clearTimeout(saveTimer)
 if(!reader||!reader.ready)return
 const {book,index,article}=reader,id=book.id
 const rec={...historyMap.get(id),kind:'history',id,mark:capture(book,index,article)}
 rec.visited=[...new Set([...(rec.visited||[]),rec.mark.chapter])]
 reader.meter.value=rec.mark.percent
 reader.progress.textContent=(index+1)+' / '+book.meta.chapters.length+' 章 · 全書 '+rec.mark.percent+'%'
 historyMap.set(id,rec);put('read:'+id,rec).catch(report)
}
addEventListener('scroll',()=>{if(reader?.ready){clearTimeout(saveTimer);saveTimer=setTimeout(save,160)}},{passive:true})
addEventListener('pagehide',save)
document.addEventListener('visibilitychange',()=>{if(document.hidden)save()})
function cover(row){
 const img=el('img','cover')
 img.alt=row.title+' 封面'
 const b=books.get(row.id),src=urls.get(row.id)?.[b?.meta.cover]
 if(src)img.src=src
 else if(!row.imported&&row.cover&&navigator.onLine)img.src='./books/'+row.cover
 else return el('div','cover placeholder',row.title)
 img.onerror=()=>img.replaceWith(el('div','cover placeholder',row.title))
 return img
}
function home(){
 const returning=view!=='home'
 leave();view='home';current=null
 header.replaceChildren(group('row wrap shelfbar',el('h1','grow','書架'),navigator.onLine?'':el('small','','離線'),button('Aa',settings,'type'),button('書架選單',menu,'icon','menu')))
 const list=allRows()
 const add=button('匯入書籍',importBook,'soft')
 header.querySelector('.shelfbar h1').after(add)
 const recent=list.filter(b=>saved(b.id)&&record(b.id)).sort((a,b)=>record(b.id).time-record(a.id).time)[0]
 main.className='wrap home';main.replaceChildren()
 if(recent){
   const mark=record(recent.id)
   const resume=button('繼續閱讀',()=>start(recent),'resume')
   resume.replaceChildren(group('grow',el('small','','繼續閱讀'),el('strong','truncate',recent.title)),el('small','',mark.percent+'%'),icon('next'))
   main.append(resume)
 }
 const locked=privateBook(),info=sealed
 if(info&&(!locked||!saved(locked.id))){
   const card=lockedCard(info,(key,signal,progress)=>loadPrivate(info,key,signal,progress,true),!!locked)
   card.classList.add('private-download')
   main.append(card)
 }
 const grid=group('grid'),input=el('input')
 input.type='search';input.placeholder='搜尋書名';input.setAttribute('aria-label','搜尋書名');input.value=filter
 const tabs=group('tabs')
 function draw(){
   tabs.replaceChildren(...['全部','已下載'].map((t,i)=>button(t,()=>{localOnly=!!i;draw()},localOnly===!!i?'active':'')))
   grid.replaceChildren()
   for(const row of list.filter(r=>(!localOnly||saved(r.id))&&r.title.toLowerCase().includes(filter.toLowerCase().trim()))){
     const mark=record(row.id),p=mark?.percent||0
     const bar=el('progress');bar.max=100;bar.value=p
     const link=button(row.title,()=>detail(row),'card')
     const status=state(row.id)+(saved(row.id)&&books.get(row.id).meta.version!==row.version?' · 可更新':'')
     const byline=[row.author,row.category,...(row.tags||[]).map(t=>'#'+t)].filter(Boolean).join(' · ')
     const meta=group('bookmeta',el('h3','',row.title),el('p','muted',byline),group('row meter',el('small','',status),bar,el('small','',p+'%')))
     link.replaceChildren(cover(row),meta)
     const action=saved(row.id)?button('閱讀 '+row.title,()=>start(row),'icon','book'):downloadButton(row,true)
     grid.append(group('cardbox',link,action))
   }
   if(!grid.childElementCount&&(!info||localOnly||filter))grid.append(el('p','empty',filter?'沒有符合的書名':localOnly?'還沒有下載書籍':'從「檔案」選擇一本書的 ZIP，匯入後即可離線閱讀。'))
 }
 input.oninput=()=>{filter=input.value;draw()}
 draw()
 main.append(group('search',icon('search'),input),tabs,grid)
 if(returning)sync()
}
function refresh(){
 if(view==='home')home()
 else if(view==='detail')detail(rows.find(r=>r.id===current.id)||current)
}
function downloadButton(row,compact=false){
 if(row.imported&&books.get(row.id)?.access&&sealed)return button('重新下載',()=>loadPrivate(sealed,books.get(row.id).access.key,new AbortController().signal,()=>{},false),'soft')
 if(row.imported)return button('重新匯入',importBook,'soft')
 const job=jobs.get(row.id)
 const label=job?'取消下載 '+job.text:saved(row.id)?'更新書籍':books.has(row.id)?'重新下載':'整本下載'
 const b=button(label,()=>job?job.controller.abort():install(row),compact&&!job?'icon':'soft',job?'close':'down')
 if(job)job.button=b
 return b
}
async function install(row,after){
 if(jobs.has(row.id))return toast('此書正在下載')
 if(!navigator.locks?.request||!AbortSignal.prototype.throwIfAborted)return toast('請更新瀏覽器以使用安全下載')
 if(!ready&&navigator.serviceWorker)await Promise.race([navigator.serviceWorker.ready.then(()=>{ready=true}),new Promise(ok=>setTimeout(ok,3500))])
 if(!ready)return toast('離線環境尚未就緒，請連網並使用 HTTPS 或 localhost')
 if(!navigator.onLine)return toast('請連網下載，已下載書籍仍可閱讀')
 const job={controller:new AbortController(),text:'0%'}
 const from=view,previous=current
 jobs.set(row.id,job);refresh()
 navigator.storage?.persist?.().catch(()=>{})
 try{
   const book=await download(row,job.controller.signal,(i,n)=>{
     job.text=Math.floor(i/n*100)+'%'
     if(job.button)job.button.lastChild.textContent='取消下載 '+job.text
   })
   books.set(row.id,book);await loadMedia(book)
   toast('已下載《'+row.title+'》')
   jobs.delete(row.id)
   if(after&&view===from&&current?.id===previous?.id)return after()
 }catch(e){report(e)}
 finally{jobs.delete(row.id);refresh()}
}
function start(row,i){
 if(!saved(row.id)&&row.imported)return importBook()
 if(!saved(row.id))return install(row,()=>start(row,i))
 const book=books.get(row.id),mark=record(row.id)
 return read(book,i??locate(book,mark),i==null?mark:null)
}
function toc(row,meta){
 const active=meta.chapters.find(c=>c.id===record(row.id)?.chapter)
 const link=button('全書章節',()=>openChapters(meta,historyMap.get(row.id),i=>start(row,i)),'resume')
 link.replaceChildren(icon('list'),group('grow',el('strong','','全書章節'),el('small','truncate',active?.title||'搜尋章名或跳至指定章節')),icon('next'))
 return link
}
async function detail(row){
 leave();view='detail';current=row
 row=allRows().find(r=>r.id===row.id)||row
 const b=books.get(row.id),ok=saved(row.id)
 header.replaceChildren(group('row wrap',back(home),title('書籍資訊'),button('書架選單',menu,'icon','menu')))
 main.className='wrap detail'
 const content=group('info',el('small','',row.category||'書籍'),el('h1','',row.title),el('p','',row.author||''),el('small','muted',row.chapter_count+' 章 · 約 '+row.word_count+' 字 · '+bytes(row.size_bytes)))
 const actions=group('actions')
 if(ok)actions.append(button(record(row.id)?'繼續閱讀':'開始閱讀',()=>start(row),'primary','book'))
 if(!ok||row.version!==b.meta.version||jobs.has(row.id)||b.access&&sealed&&sealed.count>b.meta.chapters.length)actions.append(downloadButton(row))
 if(ok)actions.append(button('匯出 EPUB',()=>epub(b)))
 if(b&&!jobs.has(row.id))actions.append(button('移除下載',async()=>{
   if(!confirm('移除本機書籍？閱讀紀錄會保留。'))return
   await remove(row.id);books.delete(row.id);free(row.id)
   if(b.row.imported)return home()
   refresh()
 },'muted'))
 const contents=group('contents')
 main.replaceChildren(group('row intro',cover(row),content),actions,el('p','desc',row.description),el('small','muted',(ok?'曾開啟 '+(historyMap.get(row.id)?.visited?.length||0)+' 章 · ':'')+state(row.id)+' · v'+(b?.meta.version||row.version)+(b&&row.version!==b.meta.version?' → '+row.version:'')),el('h2','','目錄'),contents)
 try{
   if(!b&&!navigator.onLine){contents.textContent='請連網取得目錄。';return}
   const meta=b?.meta||await (await fetch('./books/'+row.metadata,{cache:'no-store'})).json()
   if(!Array.isArray(meta.chapters))throw Error()
   contents.append(toc(row,meta))
 }catch{contents.textContent='請連網取得目錄。'}
}
function settings(){
 const themes=group('actions')
 const panel=sheet('閱讀設定',themes)
 function change(key,value){
   const pos=reader&&capture(reader.book,reader.index,reader.article)
   prefs[key]=value;style()
   if(reader)restore(reader.article,pos)
   try{localStorage.setItem('leaf-style',JSON.stringify(prefs))}catch(e){report(e)}
 }
 const colors=group('colors')
 const preview=el('div','sample','閱讀文字預覽')
 const warning=el('small','warning','請加大文字與背景的明暗差異。')
 warning.setAttribute('role','status')
 const fields={}
 for(const [key,label,initial] of [['bg','背景','#f1f2f4'],['ink','文字','#151515']]){
   const input=fields[key]=el('input')
   input.type='color';input.value=prefs[key]||initial
   input.setAttribute('aria-label',label+'顏色')
   input.oninput=showSample
   const field=el('label','row',label);field.append(input);colors.append(field)
 }
 const apply=button('套用顏色',()=>{
   if(!appearance.valid(fields.bg.value,fields.ink.value))return
   prefs.bg=fields.bg.value;prefs.ink=fields.ink.value
   change('theme','custom');draw()
 },'primary')
 function showSample(){
   const bg=fields.bg.value,ink=fields.ink.value
   preview.style.background=bg;preview.style.color=ink
   warning.hidden=appearance.valid(bg,ink)
   apply.disabled=!warning.hidden
 }
 const custom=group('custom',colors,preview,warning,apply)
 panel.append(custom)
 let editing=prefs.theme==='custom'
 function draw(){
   custom.hidden=!editing
   themes.replaceChildren(...Object.entries({light:'一般',dark:'深色',warm:'護眼',custom:'自訂'}).map(([k,t])=>{
     const selected=editing?k==='custom':prefs.theme===k
     const b=button(t,()=>{
       editing=k==='custom'
       if(!editing)change('theme',k)
       draw()
     },selected?'primary':'soft')
     b.setAttribute('aria-pressed',selected)
     return b
   }))
 }
 showSample();draw()
 panel.append(el('p','muted','字型　微軟正黑體（未安裝時使用系統字型）'))
 panel.append(group('type-preview',el('p','','海風吹過山林，遠處亮起一盞燈。'),el('p','','翻開下一頁，繼續閱讀。')))
 for(const [k,name,min,max,step] of [['size','字級',15,32,1],['line','行距',1.4,2.5,.05],['margin','邊距',12,48,2],['spacing','字距',0,3,.1],['paragraph','段距',0,2.5,.05]]){
   const input=el('input'),v=el('span','',prefs[k])
   Object.assign(input,{type:'range',min,max,step,value:prefs[k]});input.setAttribute('aria-label',name)
   input.oninput=()=>{v.textContent=input.value;change(k,+input.value)}
   panel.append(group('row setting',name,input,v))
 }
 const auto=el('input')
 auto.type='checkbox';auto.checked=prefs.auto;auto.onchange=()=>change('auto',auto.checked)
 const label=el('label','row setting','捲到頁底自動接續下一章')
 label.append(auto)
 panel.append(label,button('恢復預設',()=>{prefs={...defaults};change('theme','light');settings()},'soft'))
}
function menu(){
 const usage=el('p','muted')
 sheet('書架選單',button('私人書籍',()=>location.assign('./private.html'),'soft'),button('同步書目',()=>{close();return sync(true)},'soft'),button('閱讀設定',settings),button('備份與還原',()=>backup(historyMap,refresh)),el('p','',ready?'離線閱讀環境已就緒':'離線環境尚未就緒'),usage,el('p','muted','上次同步　'+(syncTime?new Date(syncTime).toLocaleString():'尚未同步')),el('p','hint','iPhone 請用 Safari 分享 → 加入主畫面，從主畫面開啟後下載或匯入書籍。系統可能回收網站資料，出發前請開飛航模式重開確認。'))
 navigator.storage?.estimate?.().then(x=>usage.textContent='網站已用 '+bytes(x.usage)+' ／ 可用配額 '+bytes(x.quota)).catch(()=>{})
}
async function read(book,index,mark,jump){
 leave();view='reader';current=book.row
 const {meta,id}=book,c=meta.chapters[index]
 const article=render(book.texts[c.file],urls.get(id))
 const session=reader={book,index,article,ready:false}
 const chapterId=c.id
 paint(article,historyMap.get(id)?.notes||[],chapterId)
 const annotate=selected=>annotations(session,historyMap.get(id)||{},async notes=>{
   const rec={...historyMap.get(id),notes}
   await put('read:'+id,rec);historyMap.set(id,rec)
 },read,selected)
 const highlight=button('畫線',()=>annotate(session.selected),'primary highlight')
 highlight.hidden=true
 document.onselectionchange=()=>{
   if(reader!==session||dialog.open)return
   const picked=selection(article)
   if(picked)session.selected=picked
   highlight.hidden=!picked
 }
 highlight.onpointerdown=e=>e.preventDefault()
 const headings=()=>sheet('章內目錄',...[...article.querySelectorAll('h1,h2,h3,h4')].map(h=>button(h.textContent,()=>{close();h.scrollIntoView()},'level'+h.tagName[1])))
 header.replaceChildren(group('row wrap',back(home),title(meta.title),button('搜尋',()=>search(book,read),'icon','search'),button('書籤與筆記',()=>annotate(),'icon','mark'),button('目錄',()=>{save();openChapters(meta,historyMap.get(id),i=>{if(i!==index)return read(book,i)},headings)},'icon','list'),button('Aa',settings,'type')))
 const meter=session.meter=el('progress'),progress=session.progress=el('small')
 meter.max=100;meter.setAttribute('aria-label','全書進度')
 header.append(group('row reading-progress',progress,meter))
 const nav=group('row nav')
 if(index)nav.append(button('上一章',()=>read(book,index-1),'soft','back'))
 nav.append(el('small','grow',(index+1)+' / '+meta.chapters.length))
 nav.append(index<meta.chapters.length-1?button('下一章',()=>read(book,index+1),'primary'):button('回書架',home,'primary'))
 main.className='reader'
 main.replaceChildren(group('row chapter',el('small','grow','第 '+(index+1)+' / '+meta.chapters.length+' 章'),button('書籍資訊',()=>detail(book.row))),article,nav,highlight)
 article.onclick=e=>{
   const a=e.target.closest('a')
   if(!a){
     if(getSelection().isCollapsed&&Math.abs(e.clientX-innerWidth/2)<innerWidth*.3&&!e.target.closest('pre,table,img,button'))
       document.body.classList.toggle('immersive')
     return
   }
   if(a.target&&navigator.onLine)return
   e.preventDefault()
   if(a.target)return toast('外部連結需要網路')
   if(a.dataset.foot)return document.getElementById('fn-'+a.dataset.foot)?.scrollIntoView()
   const [file,anchor]=a.dataset.jump.split('#')
   const next=file?meta.chapters.findIndex(x=>x.file==='chapters/'+file):index
   if(next>=0)read(book,next,null,anchor)
 }
 await Promise.allSettled([...article.querySelectorAll('img')].map(i=>i.decode()))
 if(reader!==session)return
 await document.fonts.ready
 if(reader!==session)return
 if(jump)document.getElementById('h-'+jump)?.scrollIntoView()
 else if(mark?.chapter===c.id)restore(article,mark)
 session.ready=true;save()
}
let touchY=0,swipeSession,swipeUntil=0
function advance(down){
 const s=reader
 if(!down||!prefs.auto||!s?.ready||dialog.open||document.querySelector('.directory[open]')||s.index+1>=s.book.meta.chapters.length)return
 if(scrollY+innerHeight>=document.documentElement.scrollHeight-2&&!s.advancing){
   s.advancing=true
   const immersive=document.body.classList.contains('immersive')
   read(s.book,s.index+1).catch(report)
   if(immersive)document.body.classList.add('immersive')
 }
}
addEventListener('touchstart',e=>{touchY=e.touches[0].clientY},{passive:true})
addEventListener('touchend',e=>{
 swipeSession=touchY-e.changedTouches[0].clientY>35&&!document.querySelector('dialog[open]')?reader:null
 swipeUntil=performance.now()+900
 advance(!!swipeSession)
},{passive:true})
addEventListener('scroll',()=>{if(reader&&swipeSession===reader&&performance.now()<swipeUntil)advance(true)},{passive:true})
addEventListener('wheel',e=>{const s=reader;if(e.deltaY>0)requestAnimationFrame(()=>advance(s===reader))},{passive:true})
addEventListener('keydown',e=>advance(['PageDown','ArrowDown',' '].includes(e.key)&&e.target===document.body))
function free(id){
 for(const src of Object.values(urls.get(id)||{}))URL.revokeObjectURL(src)
 urls.delete(id)
}
async function loadMedia(b){
 const blobs=await images(b)
 if(reader?.book.id===b.id)reader.retired=[...(reader.retired||[]),...Object.values(urls.get(b.id)||{})]
 else free(b.id)
 urls.set(b.id,Object.fromEntries(Object.entries(blobs).map(([f,data])=>[f,URL.createObjectURL(data)])))
}
async function sync(force=false){
 if(!navigator.onLine)return force&&toast('目前離線')
 try{
   const res=await fetch('./books/catalog.json',{cache:'no-store'})
   if(!res.ok)throw Error('書目讀取失敗')
   const data=await res.json()
   const info=sealedInfo(data)
   rows=checkCatalog(data);sealed=info;syncTime=Date.now()
   await put('catalog',{kind:'catalog',data,syncTime})
   if(view==='home'&&!document.querySelector('dialog[open]')){
     const focused=document.activeElement.matches('input[type=search]')
     home()
     if(focused)main.querySelector('input[type=search]')?.focus({preventScroll:true})
   }
   if(force)toast('書目已同步')
   const oldPrivate=privateBook()
   if(view==='home'&&oldPrivate&&!updating&&!dialog.open&&info.version.localeCompare(oldPrivate.meta.version,'en',{numeric:true})>0){
     try{
       toast('正在更新私人書籍…')
       await loadPrivate(info,oldPrivate.access.key,new AbortController().signal,()=>{},false)
     }catch(e){report(e)}
   }
   if(view==='home'&&!force){
     for(const row of rows){
       const old=books.get(row.id)
       if(view!=='home'||document.querySelector('dialog[open]')||document.activeElement.matches('input'))break
       if(!old?.row.imported&&saved(row.id)&&row.chapter_count>old.meta.chapters.length&&row.version!==old.meta.version&&!jobs.has(row.id))
         await install(row)
     }
   }
 }catch{toast('無法同步書目，請確認網路或儲存空間')}
}
async function init(){
 try{
   for(const item of await get()){
     if(item.kind==='catalog'){rows=checkCatalog(item.data);sealed=sealedInfo(item.data);syncTime=item.syncTime}
     if(item.kind==='history')historyMap.set(item.id,item)
     if(item.kind==='book')books.set(item.id,item)
   }
   await Promise.all([...books.values()].map(b=>loadMedia(b).catch(report)))
 }catch(e){report(e)}
 home()
 if(navigator.locks&&window.caches)collect().catch(report)
 if('serviceWorker' in navigator){
   navigator.serviceWorker.ready.then(()=>{ready=true});navigator.serviceWorker.register('./sw.js').catch(()=>toast('無法安裝離線環境，請連網重試'))
 }else toast('需要 HTTPS 或 localhost 才能離線閱讀')
 sync()
}
addEventListener('online',()=>{if(view==='home'&&!dialog.open)home();sync()})
addEventListener('offline',()=>{if(view==='home'&&!dialog.open)home()})
init()
