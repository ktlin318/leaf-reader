import {el} from './render.mjs'
import {button,group,icon,report} from './ui.mjs'

const sizes=[30,50,100,200]
export function chapterOptions(meta){
 const novel=/小說|玄幻|奇幻|武俠|修仙|仙俠|言情|穿越|網文/.test([meta.category,...(meta.tags||[])].join(' '))
 const parts=!!meta.parts?.length&&!novel
 return {grid:novel||(!parts&&!meta.category),size:parts?'parts':100,reverse:false}
}
export function entries(meta){
 let number=0
 return meta.chapters.map((c,i)=>{
   const match=c.title.normalize('NFKC').match(/^第\s*(\d+)\s*[章回節]/)
   const normal=!c.kind||c.kind==='chapter'
   const n=match?Number(match[1]):normal?number+1:null
   if(n!=null)number=n
   const name=c.title.replace(/^第\s*[\d０-９一二三四五六七八九十百千萬零〇兩]+\s*[章回節][\s、：:．.－-]*/,'')
   return {c,i,n,name:name||c.title,key:c.title.normalize('NFKC').toLowerCase()}
 })
}
export function openChapters(meta,history,start,outline){
 const key='leaf-toc:'+meta.id, opt=chapterOptions(meta)
 try{
   const saved=JSON.parse(localStorage.getItem(key))
   if(typeof saved?.grid==='boolean')opt.grid=saved.grid
   if(sizes.includes(saved?.size)||saved?.size==='parts'&&meta.parts?.length)opt.size=saved.size
   opt.reverse=saved?.reverse===true
 }catch{}
 const all=entries(meta),visited=new Set(history?.visited)
 const current=all.find(e=>e.c.id===history?.mark?.chapter)
 const dlg=el('dialog','directory'),list=group('chapter-list')
 const exit=()=>dlg.close()
 const top=group('row',button('關閉',exit,'icon','back'),el('strong','grow truncate',meta.title))
 if(outline)top.append(button('章內目錄',()=>{exit();outline()}))
 const field=el('input')
 field.type='search';field.placeholder='輸入章號或搜尋章名';field.setAttribute('aria-label',field.placeholder)
 const mode=button('',()=>{opt.grid=!opt.grid;update()})
 const sort=button('',()=>{opt.reverse=!opt.reverse;update()})
 const size=el('select')
 size.setAttribute('aria-label','分組方式')
 if(meta.parts?.length)size.add(new Option('依篇章','parts'))
 for(const n of sizes)size.add(new Option(n+' 章',n))
 size.value=opt.size
 size.onchange=()=>{opt.size=size.value==='parts'?'parts':Number(size.value);expanded.clear();update()}
 const expanded=new Set(),status=el('small','grow')
 status.setAttribute('role','status')
 const locate=button('目前章節',()=>{field.value='';draw(true)})
 locate.disabled=!current
 const controls=group('row controls',mode,sort,size,locate)
 const bar=group('directory-bar',top,group('search',icon('search'),field),controls,status)
 dlg.append(group('directory-inner',bar,list))
 document.body.append(dlg)
 dlg.onclose=()=>dlg.remove()
 dlg.showModal()
 function update(){
   try{localStorage.setItem(key,JSON.stringify(opt))}catch(e){report(e)}
   draw(true)
 }
 function cell(e){
   const active=e===current,seen=visited.has(e.c.id)
   const b=button(e.c.title,()=>{exit();return start(e.i)},'entry')
   if(active)b.setAttribute('aria-current','location')
   else if(seen)b.classList.add('visited')
   b.setAttribute('aria-description',active?'目前閱讀':seen?'已開啟':'未讀')
   if(opt.grid){
     const label=e.n===null?({preface:'前言',appendix:'附錄',references:'參考資料'}[e.c.kind]||'其他'):'第 '+e.n+' 章'
     b.replaceChildren(el('strong','truncate',label),el('span','truncate',e.name))
   }
   return b
 }
 function draw(focus=false){
   for(const [b,t] of [[mode,opt.grid?'三欄':'單欄'],[sort,opt.reverse?'倒序':'正序']]){
     b.textContent=b.title=t;b.setAttribute('aria-label',t)
   }
   const q=field.value.normalize('NFKC').trim().toLowerCase()
   const number=/^\d+$/.test(q)
   const hits=q?all.filter(e=>number?e.n===Number(q):e.key.includes(q)):all.slice()
   if(opt.reverse)hits.reverse()
   status.textContent=(q?'符合 '+hits.length+' 章':'共 '+all.length+' 章')+'　·　✓ 已開啟'
   list.replaceChildren();list.scrollTop=0
   if(!hits.length){list.append(el('p','empty','找不到符合的章節'));return}
   const groups=new Map()
   for(const e of hits){
     const id=q?null:opt.size==='parts'?e.c.part_id:all.length>opt.size?Math.floor(e.i/opt.size):null
     // Keep unassigned sections in their original sequence.
     const bucket=id==null&&!q&&opt.size==='parts'?'single:'+e.i:id
     if(!groups.has(bucket))groups.set(bucket,[])
     groups.get(bucket).push(e)
   }
   for(const [id,items] of groups){
     const box=group(opt.grid?'entries triple':'entries')
     const fill=()=>box.replaceChildren(...items.map(cell))
     if(id==null||String(id).startsWith('single:')){fill();list.append(box);continue}
     const active=items.includes(current)
     const label=opt.size==='parts'?meta.parts.find(p=>p.id===id)?.title:
       '第 '+(id*opt.size+1)+'～'+Math.min(all.length,(id+1)*opt.size)+' 章'
     const section=el('details'),summary=el('summary','',label)
     if(active)summary.append(el('small','','目前閱讀'))
     section.append(summary,box)
     if(focus&&(active||!current&&items.includes(hits[0])))expanded.add(id)
     section.open=expanded.has(id)
     if(section.open)fill()
     section.ontoggle=()=>{
       if(!section.isConnected)return
       if(section.open){expanded.add(id);if(!box.childElementCount)fill()}
       else expanded.delete(id)
     }
     list.append(section)
   }
   if(focus)requestAnimationFrame(()=>{
     const selected=list.querySelector('[aria-current]')
     if(selected)list.scrollTop+=selected.getBoundingClientRect().top-list.getBoundingClientRect().top-(list.clientHeight-selected.offsetHeight)/2
   })
 }
 field.oninput=()=>draw(!field.value)
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&list.querySelectorAll('.entry').length===1)list.querySelector('.entry').click()}
 draw(true)
}
