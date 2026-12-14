import {el} from './render.mjs'
const paths={
 book:'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',
 back:'M15 5L8 12L15 19',next:'M9 5L16 12L9 19',
 down:'M12 3V15M7 10L12 15L17 10M4 15V20H20V15',
 search:'M17 17L22 22M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10',
 menu:'M4 6H20M4 12H20M4 18H20',close:'M6 6L18 18M6 18L18 6',
 list:'M8 6H21M8 12H21M8 18H21M3 6H4M3 12H4M3 18H4',
 check:'M4 12L10 18L20 6',mark:'M6 21V4Q6 3 7 3H17Q18 3 18 4V21L12 17Z',
 more:'M4 12H5M11 12H12M18 12H19'
}
export function icon(key){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
 p.setAttribute('d',paths[key]);svg.append(p);return svg
}
export function group(cls,...nodes){
 const box=el('div',cls);box.append(...nodes);return box
}
export function button(label,fn,cls='',key){
 const b=el('button',cls,cls.includes('icon')?'':label)
 b.type='button';b.title=label;b.setAttribute('aria-label',label)
 if(key)b.prepend(icon(key))
 b.onclick=()=>Promise.resolve().then(fn).catch(report)
 return b
}
let timer
export function toast(text){
 const box=document.querySelector('aside')
 box.textContent=text;box.hidden=false;clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,4200)
}
export function report(e){
 console.error(e)
 toast(e.name==='QuotaExceededError'?'儲存空間不足，請釋放空間再試':e.name==='AbortError'?'已取消下載':e.message||'操作失敗，請重試')
}
export const dialog=document.querySelector('dialog')
export const close=()=>dialog.close()
export function sheet(title,...items){
 const panel=document.querySelector('#sheet')
 panel.replaceChildren(group('row',el('h2','grow',title),button('關閉',close,'icon','close')),...items)
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
 return panel
}
dialog.onclick=e=>{if(e.target===dialog)close()}

