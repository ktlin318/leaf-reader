import {safeId,transaction} from './storage.mjs'
import {el} from './render.mjs'
import {group,button,sheet,close,toast,report} from './ui.mjs'
import {capture} from './position.mjs'

export function validateBackup(data){
 const range=(x,max)=>Number.isFinite(x)&&x>=0&&x<=max
 const integer=n=>Number.isSafeInteger(n)&&n>=0
 const str=x=>typeof x==='string'&&x.length<=20000
 const position=m=>m&&safeId(m.chapter)&&integer(m.index)&&integer(m.paragraph)&&str(m.anchor)&&
   range(m.offset,1e5)&&range(m.ratio,1)&&range(m.percent,100)&&integer(m.time)&&str(m.version)
 if(data?.format!=='leaf-1'||!Array.isArray(data.records)||new Set(data.records.map(x=>x.id)).size!==data.records.length||
 data.records.some(r=>r.kind!=='history'||!safeId(r.id)||!position(r.mark)||
   r.notes!==undefined&&(!Array.isArray(r.notes)||r.notes.some(n=>!position(n.pos)||!str(n.quote)||!str(n.memo)||!integer(n.block)||!integer(n.start)))||
   r.visited!==undefined&&(!Array.isArray(r.visited)||!r.visited.every(safeId))))throw Error('備份格式有誤')
 return data.records
}
export function saveFile(blob,name){
 const link=el('a');link.download=name;link.href=URL.createObjectURL(blob)
 document.body.append(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
export function backup(map,refresh){
 const input=el('input')
 input.type='file';input.accept='.json,application/json'
 input.onchange=async()=>{
   try{
     const file=input.files[0];if(!file)return
     if(file.size>10000000)throw Error('備份超過 10 MB')
     const entries=validateBackup(JSON.parse(await file.text()))
     if(!confirm('還原 '+entries.length+' 本的閱讀紀錄與註記？其中 '+entries.filter(x=>map.has(x.id)).length+' 本將覆蓋現有紀錄。'))return
     await transaction(entries.map(r=>['read:'+r.id,r]))
     entries.forEach(r=>map.set(r.id,r));close();refresh();toast('還原完成')
   }catch(e){close();report(e)}
 }
 sheet('閱讀資料',el('p','hint','包含進度、已讀過的章節、書籤與筆記。書籍檔案請另行下載。'),
   button('匯出 JSON 備份',()=>saveFile(new Blob([JSON.stringify({format:'leaf-1',records:[...map.values()]})],{type:'application/json'}),'leaf-backup.json')),
   button('還原 JSON 備份',()=>input.click()))
}
export function search(book,open){
 const input=el('input'),results=group('toc')
 input.type='search';input.placeholder='搜尋本書全文';input.className='query'
 input.oninput=()=>{
   results.replaceChildren()
   const q=input.value.toLowerCase().trim()
   if(!q)return
   book.meta.chapters.forEach((c,i)=>{
     const s=book.texts[c.file],index=s.toLowerCase().indexOf(q)
     if(index<0)return
     results.append(button(c.title+'　…'+s.slice(Math.max(0,index-14),index+q.length+22)+'…',async()=>{
       await open(book,i)
       const node=[...document.querySelectorAll('article>*')].find(n=>n.textContent.toLowerCase().includes(q))
       if(node){node.scrollIntoView();node.classList.add('found')}
     }))
   })
   if(!results.childElementCount)results.textContent='沒有符合的內容'
 }
 sheet('搜尋本書',input,results);input.focus()
}
export function paint(article,notes,chapter){
 for(const mark of article.querySelectorAll('mark')){
   const parent=mark.parentNode;mark.replaceWith(mark.textContent);parent.normalize()
 }
 const ranges=[]
 for(const n of notes){
   if(!n.quote||n.pos.chapter!==chapter)continue
   let box=article.children[n.block]
   if(!box?.textContent.includes(n.quote))box=[...article.children].find(b=>b.textContent.includes(n.quote))
   if(!box)continue
   const start=box.textContent.startsWith(n.quote,n.start)?n.start:box.textContent.indexOf(n.quote)
   const walker=document.createTreeWalker(box,NodeFilter.SHOW_TEXT)
   let node,at=0
   while((node=walker.nextNode())){
     const a=Math.max(0,start-at),b=Math.min(node.length,start+n.quote.length-at)
     if(a<b&&!node.parentElement.closest('math'))ranges.push([node,a,b])
     at+=node.length
   }
 }
 ranges.sort((a,b)=>b[1]-a[1]).forEach(([node,a,b])=>{
   if(node.length<b)return
   const r=document.createRange();r.setStart(node,a);r.setEnd(node,b);r.surroundContents(el('mark'))
 })
}
export function selection(article){
 const s=getSelection()
 if(!s.rangeCount||s.isCollapsed)return
 const r=s.getRangeAt(0),block=[...article.children].findIndex(n=>n.contains(r.commonAncestorContainer))
 if(block<0||!s.toString().trim())return
 const before=r.cloneRange()
 before.selectNodeContents(article.children[block]);before.setEnd(r.startContainer,r.startOffset)
 return {block,start:before.toString().length,quote:s.toString().slice(0,20000)}
}
export function annotations(session,rec,write,open,selected){
 const {book,index,article}=session,notes=rec.notes||[],pos=capture(book,index,article)
 const update=async list=>{
   close();await write(list);paint(article,list,pos.chapter);toast('已儲存')
 }
 function edit(n,i){
   const memo=el('textarea');memo.placeholder='寫下想法（選填）';memo.value=n.memo;memo.maxLength=20000
   sheet(n.quote?'畫線與筆記':'章節書籤',el('p','hint',n.quote||book.meta.chapters.find(c=>c.id===n.pos.chapter)?.title||'原章節已移除'),memo,
     button('儲存',()=>{const list=notes.slice();list[i]={...n,memo:memo.value};return update(list)},'primary'),
     ...(i<notes.length?[button('刪除此筆',()=>update(notes.filter((_,j)=>j!==i)))]:[]))
 }
 const add=()=>edit({pos,quote:'',memo:'',block:0,start:0,...selected},notes.length)
 if(selected)return add()
 const panel=sheet('書籤與筆記',button('新增目前位置書籤',add,'soft','mark'),el('p','muted','選取同一段內的文字，再點「畫線」即可加入筆記。'))
 notes.forEach((n,i)=>{
   const j=book.meta.chapters.findIndex(c=>c.id===n.pos.chapter)
   panel.append(group('row note',button((n.quote||book.meta.chapters[j]?.title||'已移除章節')+' '+n.memo,async()=>{
     if(j<0){close();return toast('原章節已移除')}
     await open(book,j,n.pos)
     if(n.quote)[...document.querySelectorAll('article>*')].find(b=>b.textContent.includes(n.quote))?.scrollIntoView()
   },'grow'),button('編輯',()=>edit(n,i))))
 })
}
