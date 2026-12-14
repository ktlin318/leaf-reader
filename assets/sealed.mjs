import {prepare} from './import.mjs'
import {download,verify} from './storage.mjs'
import {el} from './render.mjs'
import {button,group,sheet,close,report,toast,dialog} from './ui.mjs'

export function sealedInfo(data){
 const s=data.sealed
 if(s==null)return null
 if(!/^[a-f0-9]{24}$/.test(s.keyId)||!/^\d+\.\d+\.\d+$/.test(s.version)||
    !Number.isSafeInteger(s.count)||s.count<1||!Number.isSafeInteger(s.bytes)||s.bytes<28||s.bytes>256*1024**2+28||
    !Array.isArray(s.chunks)||s.chunks.length!==Math.ceil(s.bytes/196608)||s.chunks.some(h=>!/^[a-f0-9]{64}$/.test(h)))
   throw Error('私人書目格式錯誤')
 return s
}
async function unlock(password){
 const text=password.trim()
 if(!/^[A-Za-z0-9_-]{22}$/.test(text))throw Error('請輸入完整的 22 碼下載密碼')
 const bytes=Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')+'=='),c=>c.charCodeAt(0))
 return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt'])
}
export async function receive(s,key,signal,progress){
 const all=new Uint8Array(s.bytes)
 let offset=0
 for(const hash of s.chunks){
   signal.throwIfAborted()
   const res=await fetch('./books/sealed/'+hash+'.bin',{signal,redirect:'error'})
   if(!res.ok)throw Error('下載未完成，請稍後重試')
   const buf=await res.arrayBuffer()
   await verify(buf,{size:Math.min(196608,s.bytes-offset),sha256:hash,path:'加密書籍'})
   all.set(new Uint8Array(buf),offset);offset+=buf.byteLength
   progress(Math.floor(55*offset/s.bytes))
 }
 let zip
 try{
   zip=await crypto.subtle.decrypt({name:'AES-GCM',iv:all.subarray(0,12),additionalData:new TextEncoder().encode('leaf-v1')},key,all.subarray(12))
 }catch{throw Error('密碼不正確或檔案損毀，請重新輸入')}
 const {row,source}=await prepare(new Blob([zip]))
 if(row.version!==s.version||row.chapter_count!==s.count)throw Error('私人書籍版本不符')
 return download(row,signal,(i,n)=>progress(55+Math.floor(45*i/n)),source,{key,keyId:s.keyId})
}
export function lockedCard(s,start,updating){
 const label=updating?'更新私人書籍':'下載私人書籍'
 const b=button(label,()=>{
   if(!navigator.onLine)return toast('請連網下載')
   const input=el('input','query')
   input.type='password';input.autocomplete='off';input.placeholder='貼上 22 碼下載密碼'
   input.setAttribute('aria-label','下載密碼')
   const info=el('p','muted','密碼只在這台裝置使用。下載後可離線免密閱讀，移除書籍會一併移除金鑰。')
   info.setAttribute('role','status')
   const controller=new AbortController()
   const go=button('解鎖並下載',async()=>{
     go.disabled=true
     try{
       const key=await unlock(input.value)
       await start(key,controller.signal,n=>{info.textContent='下載與驗證中 '+n+'%'})
     }catch(e){
       if(!controller.signal.aborted){info.textContent=e.message;go.disabled=false}
     }
   },'primary')
   const panel=sheet(label,input,info,go,button('取消',close))
   dialog.addEventListener('close',()=>{
     controller.abort();input.value=''
     if(!dialog.open&&input.isConnected)panel.replaceChildren()
   },{once:true})
   input.onkeydown=e=>{if(e.key==='Enter'&&!go.disabled)go.click()}
   input.focus()
 },'card')
 b.replaceChildren(el('div','cover placeholder','私人書籍'),group('bookmeta',el('h3','',label),
    el('p','muted',s.count+' 章 · '+(s.bytes/1048576).toFixed(1)+' MB · 已加密'),el('span','private-note','輸入密碼後顯示書名'),el('span','private-arrow','›')))
 return group('cardbox',b)
}
