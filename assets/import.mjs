import {checkCatalog,download,get,verify} from './storage.mjs'
import schema from './schema.mjs'
import {el} from './render.mjs'
import {sheet,button,close,dialog,toast,report} from './ui.mjs'

const MB=1024**2,utf=new TextDecoder('utf-8',{fatal:true})
function require(ok,message='ZIP 格式錯誤，請使用拾頁匯出的書籍 ZIP'){
 if(!ok)throw Error(message)
}
function validate(value,rule){
 if(rule.type==='array'){
   require(Array.isArray(value)&&value.length>=(rule.minItems||0))
   if(rule.uniqueItems)require(new Set(value).size===value.length)
   value.forEach(v=>validate(v,rule.items))
 }else if(rule.type==='object'){
   require(value&&typeof value==='object'&&!Array.isArray(value)&&rule.required.every(k=>Object.hasOwn(value,k)))
   for(const [k,v] of Object.entries(value)){
     require(Object.hasOwn(rule.properties,k))
     validate(v,rule.properties[k])
   }
 }else{
   require(typeof value==='string'&&value.length>=(rule.minLength||0))
   if(rule.const)require(value===rule.const)
   if(rule.pattern)require(new RegExp(rule.pattern).test(value))
   if(rule.enum)require(rule.enum.includes(value))
   if(rule.format==='date')require(new Date(value).toISOString().slice(0,10)===value)
 }
}
const crcTable=Array.from({length:256},(_,n)=>{
 for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0)
 return n
})
// Accept the single-volume ZIP32 layout produced by pack_books.py only.
async function unzip(file){
 require(file.size>=22&&file.size<=256*MB,'書籍 ZIP 無效或超過 256 MB')
 const bytes=new Uint8Array(await file.arrayBuffer()),view=new DataView(bytes.buffer)
 const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true)
 const end=bytes.length-22,entries=new Map()
 require(u32(end)===0x06054b50&&u32(end+4)===0&&u16(end+20)===0)
 const count=u16(end+10),start=u32(end+16)
 require(count===u16(end+8)&&count<=12000&&start+u32(end+12)===end)
 let pos=start,total=0,cursor=0
 for(let i=0;i<count;i++){
   require(pos+46<=end&&u32(pos)===0x02014b50)
   const flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),packed=u32(pos+20),size=u32(pos+24)
   const n=u16(pos+28),offset=u32(pos+42)
   require(!(flags&~2048)&&[0,8].includes(method)&&u16(pos+34)===0)
   require(offset===cursor&&u32(offset)===0x04034b50&&u16(offset+6)===flags&&u16(offset+8)===method)
   require(u32(offset+14)===crc&&u32(offset+18)===packed&&u32(offset+22)===size&&u16(offset+26)===n)
   const name=utf.decode(bytes.subarray(pos+46,pos+46+n))
   require(name===utf.decode(bytes.subarray(offset+30,offset+30+n))&&!entries.has(name))
   require(!/[\\:\x00-\x1f]/.test(name)&&name.split('/').every(x=>x&&x!=='.'&&x!=='..'),'檔案路徑不安全')
   const data=offset+30+n+u16(offset+28)
   cursor=data+packed
   total+=size
   require(cursor<=start&&size<=32*MB&&total<=256*MB,'書籍解壓後過大或損毀')
   entries.set(name,{size,method,data,packed,crc})
   pos+=46+n+u16(pos+30)+u16(pos+32)
 }
 require(pos===end&&cursor===start)
 async function read(name){
   const {size,method,data,packed,crc}=entries.get(name)
   let out=bytes.subarray(data,data+packed)
   if(method===8){
     let decoder
     try{decoder=new DecompressionStream('deflate-raw')}catch{throw Error('此瀏覽器不支援 ZIP 解壓縮，請更新 Safari')}
     const stream=new Blob([out]).stream().pipeThrough(decoder).getReader()
     out=new Uint8Array(size)
     let i=0
     while(true){
       const {done,value}=await stream.read()
       if(done)break
       if(i+value.length>size){await stream.cancel();throw Error('解壓大小錯誤')}
       out.set(value,i);i+=value.length
     }
     require(i===size)
   }
   let check=-1
   for(const b of out)check=crcTable[(check^b)&255]^(check>>>8)
   require(out.length===size&&((check^-1)>>>0)===crc,'ZIP 內容損毀')
   return out
 }
 return {entries,read}
}
function checkSvg(bytes){
 const src=utf.decode(bytes)
 require(!/<!|<\?/.test(src),'不安全 SVG')
 const doc=new DOMParser().parseFromString(src,'image/svg+xml')
 require(doc.documentElement.localName==='svg')
 for(const e of doc.querySelectorAll('*')){
   require(e.namespaceURI==='http://www.w3.org/2000/svg'&&/^(svg|g|path|circle|ellipse|rect|polygon|polyline|line|text|tspan|title|desc)$/.test(e.tagName),'不安全 SVG 元素')
   for(const a of e.attributes){
     if(a.name==='xmlns'&&a.value===e.namespaceURI)continue
     require(/^(x|y|x1|x2|y1|y2|width|height|viewBox|rx|ry|r|cx|cy|d|points|fill|stroke|stroke-width|opacity|fill-opacity|stroke-opacity|transform|font-size|font-weight|font-family|text-anchor|stroke-linecap|stroke-linejoin)$/.test(a.name)&&!/url|[\\:;/&]/i.test(a.value),'不安全 SVG 屬性')
   }
 }
}
export async function prepare(file){
 const {entries,read}=await unzip(file)
 require(entries.has('catalog.json'),'找不到書目，請選擇單本書籍 ZIP')
 const rows=checkCatalog(JSON.parse(utf.decode(await read('catalog.json'))))
 require(rows.length===1)
 const {resources,metadata,id,version}=rows[0],base=metadata.slice(0,-'metadata.json'.length)
 require(entries.size===resources.length+1&&new Set(resources.map(r=>r.path)).size===resources.length)
 for(const r of resources)require(entries.get(base+r.path)?.size===r.size,'檔案缺漏或大小不符')
 const source=async r=>{
   const bytes=await read(base+r.path)
   await verify(bytes,r)
   if(r.path.endsWith('.svg'))checkSvg(bytes)
   return bytes
 }
 const meta=JSON.parse(utf.decode(await source(resources[0])))
 validate(meta,schema)
 require(meta.id===id&&meta.version===version&&meta.created_at<=meta.updated_at)
 const parts=(meta.parts||[]).map(p=>p.id)
 for(const ids of [parts,meta.chapters.map(c=>c.id),meta.chapters.map(c=>c.file)])require(ids.length===new Set(ids).size,'章節或篇章重複')
 let prev,last=-1
 meta.chapters.forEach((c,i)=>{
   require(resources[i+1]?.path===c.file,'章節順序不符')
   if(c.part_id&&prev!==c.part_id){
     const index=parts.indexOf(c.part_id)
     require(index>last,'篇章順序不符');last=index
   }
   prev=c.part_id
 })
 const row={...meta,metadata,resources,chapter_count:meta.chapters.length,word_count:0,
   size_bytes:resources.reduce((n,r)=>n+r.size,0),imported:true}
 delete row.parts;delete row.chapters
 if(meta.cover)row.cover=base+meta.cover
 const old=await get('book:'+id)
 if(old)require(version.localeCompare(old.meta.version,'en',{numeric:true})>=0,'此版本較舊，已保留原書')
 return {row,old,source}
}
export function chooseBook(done){
 const input=el('input')
 input.type='file';input.accept='.zip,application/zip,application/x-zip-compressed'
 input.onchange=async()=>{
   const file=input.files[0]
   if(!file)return
   const controller=new AbortController()
   const status=el('p','','正在檢查書籍…'),bar=el('progress')
   bar.className='import-progress'
   const cancel=button('取消匯入',()=>{controller.abort();close()},'soft')
   const panel=sheet('匯入書籍',status,bar,cancel)
   const abort=()=>{
     controller.abort()
     if(status.isConnected&&!dialog.open)panel.replaceChildren()
   }
   dialog.addEventListener('close',abort,{once:true})
   try{
     const {row,old,source}=await prepare(file)
     if(controller.signal.aborted||!status.isConnected||!dialog.open)return
     status.textContent='《'+row.title+'》 · '+row.chapter_count+' 章 · v'+row.version
     if(old)status.append(el('p','muted','目前為《'+old.meta.title+'》 '+old.meta.chapters.length+' 章 · v'+old.meta.version+'。更新會保留閱讀紀錄與筆記。'))
     bar.hidden=true
     const go=button(old?'確認更新':'確認匯入',async()=>{
       go.disabled=true;bar.hidden=false
       try{
         const book=await download(row,controller.signal,(i,n)=>{
           bar.max=n;bar.value=i
           status.textContent='正在驗證 '+i+' / '+n
         },source)
         await done(book)
         toast('已匯入《'+row.title+'》 '+row.chapter_count+' 章')
       }catch(e){if(!controller.signal.aborted){close();report(e)}}
     },'primary')
     panel.insertBefore(go,cancel)
   }catch(e){if(!controller.signal.aborted){close();report(e)}}
 }
 input.click()
}
