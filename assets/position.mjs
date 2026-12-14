export function locate(book,mark){
  const i=book.meta.chapters.findIndex(c=>c.id===mark?.chapter)
  return i<0?Math.min(mark?.index||0,book.counts.length-1):i
}
export function percent(counts,i,ratio){
  const sum=a=>a.reduce((x,y)=>x+y,0)
  return Math.round(100*(sum(counts.slice(0,i))+counts[i]*ratio)/sum(counts))
}
export function capture(book,index,article){
  const nodes=[...article.children]
  let h=0,p=0
  nodes.forEach((node,i)=>{
    if(node.getBoundingClientRect().top<=85){
      p=i
      if(node.id.startsWith('h-'))h=i
    }
  })
  const r=nodes[p].getBoundingClientRect()
  const max=document.documentElement.scrollHeight-innerHeight
  const ratio=max>0?Math.min(1,Math.max(0,scrollY/max)):0
  return {chapter:book.meta.chapters[index].id,index,anchor:nodes[h].id,paragraph:p-h,
    offset:Math.max(0,(80-r.top)/(r.height||1)),ratio,percent:percent(book.counts,index,ratio),
    version:book.meta.version,time:Date.now()}
}
export function restore(article,mark){
  if(!mark)return scrollTo(0,0)
  const nodes=[...article.children],i=nodes.findIndex(n=>n.id===mark.anchor)
  const node=nodes[i+mark.paragraph]
  if(i<0||!node||nodes.slice(i+1,i+mark.paragraph+1).some(n=>n.id.startsWith('h-')))
    return scrollTo(0,mark.ratio*(document.documentElement.scrollHeight-innerHeight))
  const r=node.getBoundingClientRect()
  scrollBy(0,r.top-80+mark.offset*r.height)
}
