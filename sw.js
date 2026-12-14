const prefix='leaf-shell:'+self.registration.scope+':',name=prefix+'0153112fbfedb220b2'
const files=["index.html", "manifest.json", "assets/app.mjs", "assets/chapters.mjs", "assets/epub.mjs", "assets/icon-192.png", "assets/icon-512.png", "assets/import.mjs", "assets/notes.mjs", "assets/parse.mjs", "assets/position.mjs", "assets/render.mjs", "assets/schema.mjs", "assets/sealed.mjs", "assets/storage.mjs", "assets/style.css", "assets/theme.js", "assets/ui.mjs", "assets/vendor/katex.mjs", "assets/vendor/marked.mjs"]
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(name)
 await cache.addAll(files.map(f=>new Request(new URL(f,self.registration.scope),{cache:'reload'})))
})()))
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==name)await caches.delete(k)
 await clients.claim()
})()))
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url)
 if(e.request.method!=='GET'||!url.href.startsWith(self.registration.scope))return
 const path=url.href.slice(self.registration.scope.length).split('?')[0]||'index.html'
 if(files.includes(path))e.respondWith(caches.open(name).then(async c=>(await c.match(new URL(path,self.registration.scope)))||fetch(e.request)))
})
