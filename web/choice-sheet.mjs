import {t} from './i18n.mjs'
import {fold} from './place-search.mjs'

let active=null

// The original select owns the value, translated options, label and change handlers.
// Mount a separate modal only while choosing, including inside an existing form.
export function dismissChoice(){
  if(!active)return false
  const {panel,field}=active
  active=null
  field.setAttribute('aria-expanded','false')
  panel.close()
  panel.remove()
  if(field.isConnected)field.focus({preventScroll:true})
  return true
}

function element(tag,cls,text){
  const el=document.createElement(tag)
  el.className=cls
  if(text)el.textContent=text
  return el
}

function icon(path){
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  const line=document.createElementNS(ns,'path')
  line.setAttribute('d',path)
  svg.append(line)
  return svg
}

function openChoice(field){
  if(active || field.disabled || !field.options.length)return
  const country=field.id.endsWith('-country')
  const title=field.labels[0]?.textContent || field.getAttribute('aria-label') || t('请选择','Choose')
  const panel=element('dialog','choiceSheet')
  const head=element('div','choiceHead')
  const heading=element('h2','',title)
  heading.id='choiceTitle'
  panel.setAttribute('aria-labelledby',heading.id)
  const close=element('button','choiceClose')
  close.setAttribute('aria-label',t('关闭','Close'))
  close.append(icon('M6 6l12 12M18 6L6 18'))
  close.onclick=dismissChoice
  head.append(heading,close)
  panel.append(head)

  const list=element('div','choiceList')
  list.setAttribute('role','listbox')
  list.setAttribute('aria-labelledby',heading.id)
  const empty=element('p','choiceEmpty',t('没有匹配项，请换个关键词','No matches. Try another search.'))
  empty.setAttribute('role','status')
  empty.hidden=true
  const rows=[]
  let current
  function highlight(row,focus){
    if(current)current.tabIndex=-1
    current=row
    if(!row)return
    row.tabIndex=0
    if(focus)row.focus({preventScroll:true})
    row.scrollIntoView({block:'nearest'})
  }
  function choose(option){
    if(active?.panel!==panel)return
    dismissChoice()
    if(!field.isConnected || field.disabled || option.disabled || option.parentNode!==field ||
      option.selected)return
    field.selectedIndex=option.index
    field.dispatchEvent(new Event('input',{bubbles:true}))
    field.dispatchEvent(new Event('change',{bubbles:true}))
  }
  for(const option of field.options){
    if(option.hidden)continue
    const row=element('button','choiceRow')
    row.setAttribute('role','option')
    row.setAttribute('aria-selected',String(option.selected))
    row.tabIndex=-1
    row.disabled=option.disabled
    if(country && option.value)row.append(element('span','choiceCode',option.value))
    row.append(element('span','choiceText',option.label))
    if(option.selected)row.append(icon('M5 12l4.5 4.5L19 7'))
    row.onclick=()=>choose(option)
    rows.push({row,option,name:fold(option.label),code:fold(option.value)})
    list.append(row)
  }
  function available(){
    return rows.filter(({row})=>!row.hidden && !row.disabled).map(({row})=>row)
  }
  function start(focus){
    highlight(rows.find(({option,row})=>option.selected && !row.hidden && !row.disabled)?.row ||
      available()[0],focus)
  }
  if(rows.length>8){
    panel.classList.add('choiceLong')
    const box=element('div','choiceSearch')
    const input=element('input','')
    input.type='search'
    input.autocomplete='off'
    input.spellcheck=false
    input.maxLength=60
    input.placeholder=country?t('搜索国家、地区或代码','Search by name or code'):t('搜索手机品牌','Search phone brands')
    input.setAttribute('aria-label',input.placeholder)
    box.append(icon('M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6'),input)
    panel.append(box)
    input.oninput=()=>{
      const query=fold(input.value)
      const exact=country && query.length===2 && rows.some(item=>item.code===query)
      for(const {row,name,code} of rows)row.hidden=exact?code!==query:!name.includes(query) && !code.includes(query)
      empty.hidden=rows.some(({row})=>!row.hidden)
      list.hidden=!empty.hidden
      list.scrollTop=0
      highlight(query?available()[0]:rows.find(item=>item.option.selected)?.row || available()[0],false)
    }
    input.onkeydown=e=>{
      if(e.isComposing)return
      if(e.key==='ArrowDown'){e.preventDefault();highlight(available()[0],true)}
      if(e.key==='Enter' && available().length===1){e.preventDefault();available()[0].click()}
    }
  }
  list.onkeydown=e=>{
    const keys=['ArrowDown','ArrowUp','Home','End']
    if(!keys.includes(e.key))return
    e.preventDefault()
    const visible=available(),i=visible.indexOf(e.target)
    const next={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:visible.length-1}[e.key]
    highlight(visible[Math.max(0,Math.min(next,visible.length-1))],true)
  }
  panel.append(list,empty)
  panel.oncancel=e=>{e.preventDefault();dismissChoice()}
  panel.onclick=e=>{
    if(e.target!==panel)return
    const rect=panel.getBoundingClientRect()
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom)dismissChoice()
  }
  document.body.append(panel)
  active={panel,field}
  field.setAttribute('aria-expanded','true')
  panel.showModal()
  start(true)
}

export function enhanceChoice(field,onOpen){
  if(typeof HTMLDialogElement==='undefined' || !HTMLDialogElement.prototype.showModal)return
  const wrap=element('div','choiceField')
  field.before(wrap)
  wrap.append(field,icon('M6 9l6 6 6-6'))
  field.setAttribute('aria-haspopup','dialog')
  field.setAttribute('aria-expanded','false')
  const open=e=>{
    e.preventDefault()
    onOpen?.()
    openChoice(field)
  }
  field.onmousedown=e=>{if(e.button===0)e.preventDefault()}
  field.onclick=open
  field.onkeydown=e=>{
    if(['Enter',' ','ArrowDown','ArrowUp','F4'].includes(e.key))open(e)
  }
}
