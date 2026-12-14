import katex from './vendor/katex.mjs'
import {parse,external} from './parse.mjs'
export function el(tag,cls='',text=''){
  const n=document.createElement(tag)
  if(cls)n.className=cls
  n.textContent=text
  return n
}
// A deliberately non-interactive Mermaid flowchart subset. No directives or HTML.
function diagram(src){
  const lines=src.trim().split(/\s*(?:;|\n)\s*/)
  const head=/^(?:flowchart|graph) (TD|TB|LR)$/.exec(lines.shift())
  if(!head||!lines.length)return
  const labels=new Map(),chain=[]
  for(const line of lines){
    const nodes=line.split(/\s*-->\s*/)
    if(nodes.length<2)return
    for(const [i,node] of nodes.entries()){
      const m=/^(\w+)(?:\[([^<>\[\]]+)\])?$/.exec(node)
      if(!m||!i&&chain.length&&chain.at(-1)!==m[1])return
      if(m[2])labels.set(m[1],m[2])
      if(i||!chain.length)chain.push(m[1])
    }
  }
  const box=el('figure','diagram'+(head[1]==='LR'?' across':''))
  chain.forEach((key,i)=>{
    if(i)box.append(head[1]==='LR'?' → ':' ↓ ')
    box.append(el('span','',labels.get(key)||key))
  })
  return box
}
const tags={paragraph:'p',strong:'strong',em:'em',del:'del',blockquote:'blockquote',list_item:'li',br:'br',hr:'hr',codespan:'code'}
export function render(src,media){
  const doc=parse(src),article=el('article')
  function fill(parent,tokens){
    for(const t of tokens||[]){
      let node
      switch(t.type){
        case 'space':continue
        case 'heading':node=el('h'+t.depth);node.id='h-'+t.anchor;break
        case 'link':
          node=el('a');node.href=t.href
          if(external(t.href)){node.target='_blank';node.rel='noopener noreferrer'}
          else node.dataset.jump=t.href
          break
        case 'image':
          node=el('img');node.alt=t.text;node.src=media[t.href.slice(3)];break
        case 'noteDef':
          node=el('p','foot',t.text+'　'+t.body);node.id='fn-'+t.text;break
        case 'noteRef':
          node=el('sup');{
            const a=el('a','','['+t.text+']');a.href='#fn-'+t.text;a.dataset.foot=t.text;node.append(a)
          }break
        case 'display':case 'math':
          node=el(t.type==='math'?'span':'div','formula')
          try{katex.render(t.text,node,{output:'mathml',trust:false,displayMode:t.type==='display',maxExpand:500,maxSize:20})}
          catch{node.textContent=t.raw}
          break
        case 'code':
          if(t.lang==='mermaid')node=diagram(t.text)
          if(!node){node=el('pre');node.append(el('code','',t.text))}
          break
        case 'table':{
          node=el('div','table')
          const table=el('table')
          ;[t.header,...t.rows].forEach((row,i)=>{
            const tr=el('tr')
            row.forEach(c=>{const cell=el(i?'td':'th');fill(cell,c.tokens);tr.append(cell)})
            table.append(tr)
          })
          node.append(table);break
        }
        case 'list':node=el(t.ordered?'ol':'ul');if(t.ordered)node.start=t.start;fill(node,t.items);break
        default:
          if(Object.hasOwn(tags,t.type))node=el(tags[t.type])
          else if(t.tokens){fill(parent,t.tokens);continue}
          else {parent.append(t.text||t.raw);continue}
      }
      if(t.tokens&&t.type!=='image')fill(node,t.tokens)
      if(t.type==='codespan')node.textContent=t.text
      if(t.type==='blockquote'){
        const first=node.firstElementChild?.firstChild
        const m=first?.nodeValue?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING)\]\s*/)
        if(m){first.nodeValue=first.nodeValue.slice(m[0].length);node.prepend(el('b','',({NOTE:'補充',TIP:'小提示',IMPORTANT:'重要',WARNING:'注意'})[m[1]]))}
      }
      parent.append(node)
    }
  }
  fill(article,doc.tokens)
  return article
}
