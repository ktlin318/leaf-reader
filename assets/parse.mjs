import {Marked} from './vendor/marked.mjs'
const md=new Marked({gfm:true})
function extension(name,level,re,start){
  return {name,level,start:s=>level==='block'?s.indexOf('\n'+start):s.indexOf(start),tokenizer(s){
    const m=re.exec(s)
    if(m)return {type:name,raw:m[0],text:m[1],body:m[2]}
  }}
}
md.use({extensions:[
 extension('noteDef','block',/^\[\^([\w-]+)\]:[ \t]+([^\n]+)(?:\n|$)/,'[^'),
 extension('noteRef','inline',/^\[\^([\w-]+)\]/,'[^'),
 extension('display','block',/^\$\$([\s\S]+?)\$\$[ \t]*(?:\n|$)/,'$$'),
 extension('math','inline',/^\$([^$\n]+?)\$/,'$')
]})
export const imagePath=/^\.\.\/images\/[\p{L}\p{N}_.-]+\.(?:png|webp|jpe?g|svg)$/u
export const linkPath=/^(?:[\w一-鿿-]+\.md(?:#[\p{L}\p{N}-]+)?|#[\p{L}\p{N}-]+)$/u
export function external(url){
  try{return /^https:\/\//.test(url)&&new URL(url).protocol==='https:'}catch{return false}
}
export function parse(src){
  const tokens=md.lexer(src), anchors=[],images=[],links=[],notes=new Set(),refs=[]
  let last=0,title='',words=''
  const fail=x=>{throw Error(x)}
  md.walkTokens(tokens,t=>{
    if(t.type==='html')fail('禁止原始 HTML')
    if(t.type==='heading'){
      if(t.depth>4||t.depth>last+1||t.depth===1&&last)fail('標題層級錯誤')
      last=t.depth
      if(last===1)title=t.text
      const base=t.text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}-]+/gu,'-').replace(/^-+|-+$/g,'')||'heading-'+(anchors.length+1)
      let id=base,i=2
      while(anchors.includes(id))id=base+'-'+i++
      anchors.push(id); t.anchor=id
    }
    if(t.type==='image'){
      if(!imagePath.test(t.href)||!t.text.trim())fail('圖片路徑或替代文字錯誤')
      images.push(t.href.slice(3))
    }
    if(t.type==='link'){
      if(linkPath.test(t.href))links.push(t.href)
      else if(!external(t.href))fail('連結不安全')
    }
    if(t.type==='code'&&t.lang==='mermaid'&&/%%|click\s|https?:|<\w|javascript:|href\s/i.test(t.text))fail('圖表不可含互動或外部資源')
    if(t.type==='noteDef'){if(notes.has(t.text))fail('註腳重複');notes.add(t.text)}
    if(t.type==='noteRef')refs.push(t.text)
    if(['text','code','codespan','math','display','escape'].includes(t.type)&&!t.tokens)words+=t.text
  })
  if(!title||tokens.find(t=>t.type!=='space')?.depth!==1)fail('缺少開頭 H1')
  if(refs.some(x=>!notes.has(x)))fail('註腳不存在')
  return {tokens,title,images,links,anchors,count:[...words.replace(/\s/g,'')].length}
}
