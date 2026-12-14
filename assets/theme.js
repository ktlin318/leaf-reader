// Apply the stored palette before the first paint, including offline launches.
window.appearance=(()=>{
 const modes={light:['#ffffff','#000000'],dark:['#000000','#ffffff'],warm:['#f6efdc','#302b23']}
 const luminance=hex=>hex.slice(1).match(/../g).reduce((sum,pair,i)=>{
   const c=parseInt(pair,16)/255
   return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
 },0)
 function valid(bg,ink){
   if(![bg,ink].every(c=>/^#[0-9a-f]{6}$/i.test(c)))return false
   const a=luminance(bg),b=luminance(ink)
   return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5
 }
 function apply(prefs){
   const root=document.documentElement
   const custom=prefs.theme==='custom'&&valid(prefs.bg,prefs.ink)
   const theme=custom?'custom':Object.hasOwn(modes,prefs.theme)?prefs.theme:'light'
   const [bg,ink]=custom?[prefs.bg,prefs.ink]:modes[theme]
   root.dataset.theme=theme
   root.style.colorScheme=luminance(bg)<luminance(ink)?'dark':'light'
   root.style.setProperty('--bg',bg);root.style.setProperty('--ink',ink)
   document.querySelector('meta[name=theme-color]').content=bg
 }
 try{apply(JSON.parse(localStorage.getItem('leaf-style'))||{})}catch{apply({})}
 return {apply,valid}
})()
