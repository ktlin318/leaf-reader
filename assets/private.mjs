import {lockedCard,receive,sealedInfo} from './sealed.mjs'
import {get,put} from './storage.mjs'
import {button,close} from './ui.mjs'
import {el} from './render.mjs'

const panel=document.querySelector('section')
const shelf=()=>location.replace('./')
async function open(){
 panel.textContent='正在讀取私人書目…'
 if(!navigator.serviceWorker||!navigator.locks?.request||!window.caches){
   throw Error('請用 Safari 開啟閱讀器，以啟用離線下載。')
 }
 const registration=await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
 const available=registration.active||registration.installing||registration.waiting
 if(!available)throw Error('離線環境尚未就緒，請重新整理。')
 const books=await get()
 const cached=books.find(item=>item.kind==='catalog')?.data
 const existing=books.find(item=>item.kind==='book'&&item.access)
 let data=cached
 if(navigator.onLine){
   try{
     const res=await fetch('./books/catalog.json?private='+Date.now(),{cache:'no-store'})
     if(res.ok){
       const remote=await res.json()
       if(sealedInfo(remote))data=remote
     }
   }catch{}
 }
 const info=data&&sealedInfo(data)
 if(existing&&(!info||existing.access.keyId===info.keyId)){
   panel.replaceChildren(el('p','',existing.meta.title+' · 已下載 '+existing.meta.chapters.length+' 章'),
     button('前往書架閱讀',shelf,'primary'))
   return
 }
 if(!info)throw Error('目前無法取得私人書目，請確認網路後重試。')
 if(!navigator.onLine)throw Error('首次下載需要網路，請連線後重試。')
 const card=lockedCard(info,async(key,signal,progress)=>{
   if(!registration.active){
     await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('離線服務尚未就緒，請稍後重試。')),10000))])
   }
   const book=await receive(info,key,signal,progress)
   await put('catalog',{kind:'catalog',data,syncTime:Date.now()}).catch(()=>{})
   close()
   panel.replaceChildren(el('p','',book.meta.title+' · '+book.meta.chapters.length+' 章已下載，可離線閱讀。'),
     button('前往書架閱讀',shelf,'primary'))
 },false)
 card.classList.add('private-download')
 panel.replaceChildren(card,el('p','muted','若要從 iPhone 主畫面離線閱讀，請先加入主畫面，再從圖示開啟並下載。'))
 card.querySelector('button').click()
}
function retry(){
 open().catch(e=>panel.replaceChildren(el('p','',e.message),button('重新嘗試',retry,'soft')))
}
retry()
