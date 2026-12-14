import {parse} from './parse.mjs'

const db=new Promise((resolve,reject)=>{
  const r=indexedDB.open('leaf:'+new URL('.',location.href).pathname,1)
  r.onupgradeneeded=()=>r.result.createObjectStore('data')
  r.onsuccess=()=>resolve(r.result)
  r.onerror=()=>reject(r.error)
})
export async function transaction(changes,key){
  const tx=(await db).transaction('data',changes?'readwrite':'readonly')
  const store=tx.objectStore('data')
  let request
  if(changes)for(const [k,v] of changes)v==null?store.delete(k):store.put(v,k)
  else request=key?store.get(key):store.getAll()
  return new Promise((ok,fail)=>{
    tx.oncomplete=()=>ok(request?.result)
    tx.onabort=()=>fail(tx.error||Error('儲存失敗'))
  })
}
export const get=k=>transaction(null,k)
export const put=(k,v)=>transaction([[k,v]])
export const safeId=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]*$/.test(s)
const path=/^(metadata\.json|chapters\/[\w一-鿿-]+\.md|(?:images\/)?[\p{L}\p{N}_.-]+\.(?:png|svg|webp|jpe?g))$/u
export function checkCatalog(c){
  if(c?.schema_version!=='1.0'||!Array.isArray(c.books))throw Error('索引版本不相容')
  for(const b of c.books){
    const folder=b.metadata?.split('/')[0]
    if(!safeId(b.id)||!folder||b.metadata!==folder+'/metadata.json'||
      (folder!==b.id&&(folder!==b.title||!/^[\w一-鿿-]+$/.test(folder)))||!/^\d+\.\d+\.\d+$/.test(b.version)||!Array.isArray(b.resources)||
      b.resources[0]?.path!=='metadata.json'||b.resources.some(r=>!path.test(r.path)||!Number.isSafeInteger(r.size)||!/^[a-f0-9]{64}$/.test(r.sha256))||
      b.cover&&(!b.cover.startsWith(folder+'/')||!path.test(b.cover.slice(folder.length+1))))throw Error('書籍索引有誤')
  }
  return c.books
}
const prefix='leaf-media:'+new URL('.',location.href).pathname+':'
export const locked=(id,fn)=>navigator.locks.request(prefix+id,fn)
export async function collect(){
 const ids=new Set((await caches.keys()).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length).split(':')[0]))
 for(const id of ids)if(safeId(id))await locked(id,async()=>clean(id,(await get('book:'+id))?.name))
}
const clean=async(id,keep)=>{
  for(const name of await caches.keys())if(name.startsWith(prefix+id+':')&&name!==keep)await caches.delete(name)
}
export async function remove(id){
  return locked(id,async()=>{await put('book:'+id,null);await clean(id)})
}
export const url=(id,p)=>new URL('books/'+id+'/'+p,document.baseURI).href
export async function verify(bytes,r){
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')
  if(bytes.byteLength!==r.size||hash!==r.sha256)throw Error('完整性檢查失敗：'+r.path)
}
const decode=b=>new TextDecoder('utf-8',{fatal:true}).decode(b)
async function fetchBytes(id,r,signal){
  const res=await fetch(url(id,r.path),{cache:'no-store',signal,redirect:'error'})
  if(!res.ok)throw Error('無法取得 '+r.path)
  const bytes=await res.arrayBuffer()
  await verify(bytes,r)
  return bytes
}
export async function download(row,signal,progress,source,access){
  return locked(row.id,async()=>{
    const {id,version,resources}=row
    const name=prefix+id+':'+version+':'+crypto.randomUUID()
    const old=await get('book:'+id)
    if(old&&row.version.localeCompare(old.meta.version,'en',{numeric:true})<0)throw Error('書目版本較舊，請重新同步')
    const oldHashes=new Map(old?.row.resources.map(r=>[r.path,r.sha256]))
    if(source&&old&&row.version===old.meta.version&&
      (resources.length!==oldHashes.size||resources.some(r=>oldHashes.get(r.path)!==r.sha256)))
      throw Error('同版本內容不同，請先提高書籍版本')
    const cache=await caches.open(name)
    const reuse=async r=>{
      if(oldHashes.get(r.path)!==r.sha256)return
      let bytes
      if(r.path.endsWith('.md'))bytes=new TextEncoder().encode(old.texts[r.path]).buffer
      else if(old.media.includes(r.path))bytes=await (await (await caches.open(old.name)).match(url(id,r.path)))?.arrayBuffer()
      if(bytes){await verify(bytes,r);return bytes}
    }
    const texts={},counts=[],needed=new Set(),media=[]
    let meta,i=0,chapters
    const documents=new Map()
    try{
      for(const r of resources){
        signal.throwIfAborted()
        const bytes=source?await source(r):await reuse(r).catch(()=>null) || await fetchBytes(row.metadata.split("/")[0],r,signal)
        if(r.path==='metadata.json'){
          meta=JSON.parse(decode(bytes))
          if(meta.id!==id||meta.version!==version||meta.schema_version!=='1.0'||!meta.chapters.length||
            meta.chapters.some(c=>!safeId(c.id)||!/^chapters\/[\w一-鿿-]+\.md$/.test(c.file)))throw Error('書籍版本不符')
          chapters=new Map(meta.chapters.map(c=>[c.file,c.title]))
          if(meta.cover)needed.add(meta.cover)
        }else if(r.path.endsWith('.md')){
          const src=decode(bytes)
          const same=oldHashes.get(r.path)===r.sha256&&old.texts[r.path]===src
          const {title,count,anchors,links,images}=same&&old.parsed?.[r.path]||parse(src)
          documents.set(r.path,{title,count,anchors,links,images})
          if(chapters.get(r.path)!==title)throw Error('章名不符')
          texts[r.path]=src
          images.forEach(x=>needed.add(x))
        }else{
          const type=r.path.endsWith('.svg')?'image/svg+xml':'image/'+r.path.split('.').pop().replace(/^jpg$/,'jpeg')
          const blob=new Blob([bytes],{type})
          const img=new Image(),src=URL.createObjectURL(blob)
          try{img.src=src;await img.decode()}finally{URL.revokeObjectURL(src)}
          await cache.put(url(id,r.path),new Response(blob))
          media.push(r.path)
        }
        progress(++i,resources.length)
      }
      for(const c of meta.chapters){
        if(!texts[c.file])throw Error('章節不完整')
        const doc=documents.get(c.file)
        counts.push(doc.count||1)
        for(const link of doc.links){
          const [path,anchor]=link.split('#')
          const target=documents.get(path?'chapters/'+path:c.file)
          if(!target||anchor&&!target.anchors.includes(anchor))throw Error('章節連結無效')
        }
      }
      for(const f of needed)if(!media.includes(f)||!await cache.match(url(id,f)))throw Error('圖片不完整')
      if(source){
        if(media.some(f=>!needed.has(f))||documents.size!==meta.chapters.length)throw Error('書籍含未列出的檔案')
        row.word_count=counts.reduce((x,y)=>x+y,0)
      }
      const record={access:access||(old?.access&&source?old.access:undefined),parsed:Object.fromEntries(documents),status:'complete',kind:'book',id,row,meta,texts,counts,media,name,saved:Date.now()}
      signal.throwIfAborted()
      await put('book:'+id,record)
      await clean(id,name).catch(()=>{})
      return record
    }catch(e){await caches.delete(name).catch(()=>{});throw e}
  })
}
export async function images(book){
  const cache=await caches.open(book.name),result={}
  for(const f of book.media){
    const res=await cache.match(url(book.id,f))
    if(!res)throw Error('圖片已被系統清除，請重新下載')
    const blob=await res.blob()
    await verify(await blob.arrayBuffer(),book.row.resources.find(r=>r.path===f))
    result[f]=blob
  }
  return result
}

