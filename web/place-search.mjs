import {entriesToObject} from './compat.mjs'
import {t} from './i18n.mjs'

// Match common variant spellings while keeping the stored names and country codes intact.
const variants={臺:'台',灣:'湾',區:'区',縣:'县',鄉:'乡',鎮:'镇',東:'东',門:'门',蘭:'兰',華:'华',義:'义',龍:'龙',園:'园',馬:'马',黃:'黄',觀:'观',廣:'广',離:'离',聖:'圣',風:'风',順:'顺',萬:'万',內:'内',蓮:'莲'}
export const fold=value=>value.trim().normalize('NFD').toLowerCase().replace(/[\u0300-\u036f\s'’.-]/g,'')
  .replace(/[\u3400-\u9fff]/g,c=>variants[c]||c)
const usable=value=>typeof value==='string' && /^[\p{L}\p{M}\p{N} .’'()（）·-]{1,48}$/u.test(value)

export function suggestions(data,names,current,key,query){
  const typed=fold(query)
  const options=[]
  function match(text,fields,context='',extra=''){
    if(key!=='country' && !usable(text))return
    const name=fold(text),alias=fold(extra)
    const rank=!typed?0:name===typed||alias===typed?0:name.startsWith(typed)?1:name.includes(typed)||alias.includes(typed)?2:-1
    if(rank>=0)options.push({rank,text,context,fields})
  }
  if(key==='country'){
    const exact=typed.toUpperCase()
    if(typed.length===2 && names.has(exact))match(names.get(exact),{country:exact},exact,exact)
    else for(const [code,name] of names)match(name,{country:code},code,code)
  }else{
    const province=fold(current.province),city=fold(current.city)
    for(const [state,places] of Object.entries(data[current.country]||{})){
      if(key==='province'){match(state,{province:state}); continue}
      if(state && province && !fold(state).includes(province))continue
      for(const [town,districts] of Object.entries(places)){
        if(!usable(town))continue
        if(key==='city'){
          match(town,{province:state,city:town},state===town?'':state)
        }else if(key==='district' && (!city || fold(town).includes(city))){
          for(const district of districts)match(district,{province:state,city:town,district},town)
        }
        if(!typed && options.length>=12)break
      }
      if(!typed && options.length>=12)break
    }
  }
  return options.sort((a,b)=>a.rank-b.rank).slice(0,12)
}

export function placePicker({data,names,inputs,container,node,prefix,stop}){
  const {country}=inputs
  const search=node('input','')
  search.id=prefix+'search'
  search.type='search'
  search.autocomplete='off'
  search.hidden=true
  search.placeholder=t('搜索名称或代码，如香港、HK','Search by name or code, e.g. HK')
  search.setAttribute('aria-label',t('搜索国家或地区','Search countries or regions'))
  const toggle=node('button','','link')
  toggle.id=prefix+'find'
  const heading=node('div','','line placeHead')
  const label=country.previousElementSibling
  label.before(heading)
  heading.append(label,toggle)
  country.before(search)
  const activeFields=()=>entriesToObject(Object.entries(inputs).map(([k,input])=>[k,input.value]))
  const menu=node('div','','placeMenu')
  menu.id=prefix+'suggest'
  menu.setAttribute('role','listbox')
  menu.hidden=true
  let selected=-1,active
  function hide(){
    active?.setAttribute('aria-expanded','false')
    active?.removeAttribute('aria-activedescendant')
    menu.hidden=true
    menu.replaceChildren()
    selected=-1
    active=null
  }
  function searchMode(on){
    hide()
    toggle.textContent=on?t('取消','Cancel'):t('搜索','Search')
    toggle.setAttribute('aria-expanded',String(on))
    search.hidden=!on
    country.hidden=on
    label.htmlFor=on?search.id:country.id
    search.value=''
    if(on)search.focus()
  }
  searchMode(false)
  toggle.onclick=()=>{stop();searchMode(search.hidden)}
  function choose(key,fields){
    stop()
    if(key==='country'){
      searchMode(false)
      if(fields.country!==country.value){
        country.value=fields.country
        country.dispatchEvent(new Event('change'))
      }
    }else{
      if(key==='province' && fields.province!==inputs.province.value)inputs.city.value=inputs.district.value=''
      if(key==='city' && fields.city!==inputs.city.value)inputs.district.value=''
      for(const [field,value] of Object.entries(fields))inputs[field].value=value
    }
    hide()
  }
  function open(input,key){
    hide()
    const options=suggestions(data,names,activeFields(),key,input.value)
    if(!options.length)return
    active=input
    input.after(menu)
    input.setAttribute('aria-expanded','true')
    menu.hidden=false
    for(const option of options){
      const item=node('button','','link')
      item.type='button'
      item.id=menu.id+menu.childElementCount
      item.setAttribute('role','option')
      item.tabIndex=-1
      item.append(node('span',option.text))
      if(option.context)item.append(node('small',option.context))
      item.onmousedown=e=>e.preventDefault()
      item.onclick=()=>{choose(key,option.fields);input.blur()}
      menu.append(item)
    }
  }
  for(const [key,input] of Object.entries({...inputs,country:search})){
    input.setAttribute('role','combobox')
    input.setAttribute('aria-autocomplete','list')
    input.setAttribute('aria-expanded','false')
    input.setAttribute('aria-controls',menu.id)
    input.onfocus=()=>open(input,key)
    input.oninput=()=>open(input,key)
    input.onkeydown=e=>{
      if(e.isComposing || active!==input || menu.hidden)return
      if(e.key==='Escape'){e.preventDefault();hide();return}
      if(e.key==='Enter' && selected>=0){e.preventDefault();menu.children[selected].click();return}
      if(!['ArrowUp','ArrowDown'].includes(e.key))return
      e.preventDefault()
      const rows=menu.children
      if(selected>=0)rows[selected].setAttribute('aria-selected','false')
      selected=e.key==='ArrowDown'?(selected+1)%rows.length:(selected<=0?rows.length-1:selected-1)
      rows[selected].setAttribute('aria-selected','true')
      input.setAttribute('aria-activedescendant',rows[selected].id)
      rows[selected].scrollIntoView({block:'nearest'})
    }
  }
  container.addEventListener('focusout',e=>{
    if(e.target===active && !menu.contains(e.relatedTarget))hide()
    if(!search.hidden && !container.contains(e.relatedTarget))searchMode(false)
  })
  country.addEventListener('change',hide)
  return ()=>searchMode(false)
}
