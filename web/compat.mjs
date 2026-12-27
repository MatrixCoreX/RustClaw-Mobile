// Use capabilities, not brand or Android release. A phone can update its WebView separately.
export function prepareWebView(){
  if(typeof Element.prototype.replaceChildren!=='function'){
    Object.defineProperty(Element.prototype,'replaceChildren',{configurable:true,writable:true,
      value(...nodes){
        const fragment=document.createDocumentFragment()
        fragment.append(...nodes)
        this.textContent=''
        this.appendChild(fragment)
      }
    })
  }
}

// C2C and transfers both require a secure v4 identifier, including on pre-92 WebViews.
export function requestId(){
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID()
  const bytes=crypto.getRandomValues(new Uint8Array(16))
  bytes[6]=(bytes[6]&15)|64
  bytes[8]=(bytes[8]&63)|128
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
}

export function entriesToObject(entries){
  if(Object.fromEntries)return Object.fromEntries(entries)
  const obj={}
  for(const [key,value] of entries)
    Object.defineProperty(obj,key,{value,enumerable:true,configurable:true,writable:true})
  return obj
}
