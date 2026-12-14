import {render} from './render.mjs'
import {images} from './storage.mjs'
import {saveFile} from './notes.mjs'

const encode=s=>new TextEncoder().encode(s)
function crc(data){
 let x=-1
 for(const byte of data){
   x^=byte
   for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0)
 }
 return (x^-1)>>>0
}
function fields(...items){
 const out=[]
 for(const x of items){
   const n=Array.isArray(x)?x[0]:x
   out.push(n&255,(n>>>8)&255)
   if(Array.isArray(x))out.push((n>>>16)&255,n>>>24)
 }
 return new Uint8Array(out)
}
// EPUB requires an uncompressed mimetype entry first. All entries use ZIP STORE.
export function archive(entries){
 const files=[],directory=[]
 let offset=0
 for(const [path,content] of entries){
   const name=encode(path),data=typeof content==='string'?encode(content):content
   const common=[20,2048,0,0,33,[crc(data)],[data.length],[data.length],name.length,0]
   const head=fields([0x04034b50],...common)
   files.push(head,name,data)
   directory.push(fields([0x02014b50],20,...common,0,0,0,[0],[offset]),name)
   offset+=head.length+name.length+data.length
 }
 const size=directory.reduce((sum,a)=>sum+a.length,0)
 if(offset+size>=2**32||entries.length>=65535)throw Error('超出 EPUB 大小限制')
 return new Blob([...files,...directory,fields([0x06054b50],0,0,entries.length,entries.length,[size],[offset],0)],{type:'application/epub+zip'})
}
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export async function epub(book){
 const m=book.meta,entries=[['mimetype','application/epub+zip'],['META-INF/container.xml','<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>']]
 let manifest='<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>',spine='',nav=''
 const resources=await images(book),media={}
 for(const [i,[f,blob]] of Object.entries(resources).entries()){
   const name='image'+i+'.'+f.split('.').pop()
   entries.push([name,new Uint8Array(await blob.arrayBuffer())])
   manifest+='<item id="img'+i+'" href="'+name+'" media-type="'+blob.type+'"'+(m.cover===f?' properties="cover-image"':'')+'/>'
   media[f]='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=#'+name
 }
 const page=(t,body)=>'<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="'+xml(m.language)+'"><head><title>'+xml(t)+'</title><style>img{max-width:100%}pre{white-space:pre-wrap}.diagram span{display:block}td,th{border:1px solid;padding:.3em}</style></head><body>'+body+'</body></html>'
 m.chapters.forEach((c,i)=>{
   const a=render(book.texts[c.file],media),file='ch'+i+'.xhtml'
   for(const img of a.querySelectorAll('img'))img.setAttribute('src',img.src.split('#')[1])
   for(const link of a.querySelectorAll('[data-jump]')){
     const [f,h]=link.dataset.jump.split('#')
     link.setAttribute('href',(f?'ch'+m.chapters.findIndex(x=>x.file==='chapters/'+f)+'.xhtml':'')+(h?'#h-'+h:''))
   }
   entries.push([file,page(c.title,new XMLSerializer().serializeToString(a))])
   manifest+='<item id="c'+i+'" href="'+file+'" media-type="application/xhtml+xml"'+(a.querySelector('math')?' properties="mathml"':'')+'/>'
   spine+='<itemref idref="c'+i+'"/>'
   nav+='<li><a href="'+file+'">'+xml(c.title)+'</a></li>'
 })
 entries.push(['nav.xhtml',page(m.title,'<nav epub:type="toc"><ol>'+nav+'</ol></nav>')])
 entries.push(['book.opf','<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">urn:uuid:'+crypto.randomUUID()+'</dc:identifier><dc:title>'+xml(m.title)+'</dc:title><dc:language>'+xml(m.language)+'</dc:language><dc:creator>'+xml(m.author||'')+'</dc:creator><meta property="dcterms:modified">'+new Date().toISOString().slice(0,19)+'Z</meta></metadata><manifest>'+manifest+'</manifest><spine>'+spine+'</spine></package>'])
 saveFile(archive(entries),book.id+'.epub')
}
