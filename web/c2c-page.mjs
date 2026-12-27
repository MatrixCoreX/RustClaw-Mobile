import {entriesToObject} from './compat.mjs'
import {enhanceChoice} from './choice-sheet.mjs'
import {placePicker} from './place-search.mjs'
import {t,locale} from './i18n.mjs'
import {amount,publicAddress} from './wallet.mjs'
import {sellCapacity,sellLimit,listingAsset,assetLabel,fiatLabel,methods,regionNames,priceQuote,placeFields,areaSuggestion,draft,total,
        checkListing,assertLive,listingPayload,verifyListing,transferDraft} from './c2c.mjs'

export function setupC2C({placeData,regionLabels,$,request,node,click,notify,sheet,add,action,stat,field,close,requireOwner,
                          localAccount,time,show,reviewTransfer}){
  let mode='all',side='sell',region={},names,editing=false,revision=0,next=null,funds,owner
  let fundsRead=0,reviewing=false
  function postingOwner(){
    const pub=requireOwner()
    if(pub!==localAccount())throw Error(t('请切换至持有私钥的本机钱包','Switch to a local wallet with its private key.'))
    return pub
  }
  const value=id=>$(id).value
  const write=(id,text)=>{$(id).textContent=text}
  const title=s=>s==='sell'?t('出售','For sale'):t('求购','Wanted')
  const location=p=>[names.get(p.country),p.province,p.city,p.district].filter(Boolean).join(' · ')
  const sum=p=>total(p.quantity,p.price)+' '+p.fiat
  const label=p=>title(p.side)+' · '+assetLabel()
  const quantity=p=>amount(p.quantity)+' '+t('USD（账户）','USD (account)')
  const current=marker=>marker.isConnected && !$('c2c').hidden
  const mark=()=>document.querySelector('#form #error')
  const details=(k,v)=>{const row=stat(k,v);row.classList.add('c2cStat');add(row)}
  function consent(text){
    const l=node('label','','c2cConsent'),box=node('input','')
    box.type='checkbox'
    box.onchange=()=>{mark().textContent=''}
    l.append(box,node('span',text))
    add(l)
    return box
  }
  let cancelLookup=()=>{}
  function regionInputs(container,p,prefix,filter=false){
    cancelLookup()
    const locate=node('button',filter?t('当前地区','Current area'):t('使用当前位置','Use current location'),'soft areaLocate')
    locate.id=prefix+'locate'
    const help=node('small',t('仅使用一次大致位置，自动填写国家、省州和城市。','Use approximate location once to fill the country, state and city.'),'areaHint')
    help.setAttribute('role','status')
    if(filter){
      const quick=node('div','','areaQuick')
      const all=node('button',t('查看全部地区','All areas'),'soft areaLocate')
      all.id=prefix+'all'
      click(all,()=>{cancelLookup();region={};close();return load()})
      quick.append(locate,all)
      help.textContent=t('选择当前地区时，使用一次大致位置，按所在城市筛选。','Current area uses approximate location once to filter by city.')
      container.append(quick,help)
    }else container.append(locate,help)
    const country=node('select','')
    country.append(new Option(filter?t('全部国家或地区','All countries or regions'):t('请选择','Choose…'),''))
    for(const [code,name] of names)country.append(new Option(name,code))
    const inputs={country,province:node('input',''),city:node('input',''),district:node('input','')}
    const titles={country:t('国家或地区','Country or region'),province:t('省 / 州（选填）','Province / state (optional)'),
      city:filter?t('城市（选填）','City (optional)'):t('城市','City'),district:t('区 / 县（选填）','District (optional)')}
    for(const [key,input] of Object.entries(inputs)){
      input.id=prefix+key
      const l=node('label',titles[key])
      l.htmlFor=input.id
      input.autocomplete='off'
      if(key!=='country')input.maxLength=48
      input.value=p[key]||''
      container.append(l,input)
    }
    function sync(reset){
      for(const input of [inputs.province,inputs.city,inputs.district]){
        input.disabled=!country.value
        if(reset)input.value=''
      }
    }
    sync(false)
    let pending=false
    const stop=()=>{
      if(!pending)return
      pending=false
      Host.cancelMeetupArea()
    }
    cancelLookup=stop
    container.oninput=()=>{
      if(pending){stop();help.textContent=t('保留手动填写的地区。','Kept your manual entry.')}
    }
    country.onchange=()=>{stop();sync(true)}
    const resetPicker=placePicker({data:placeData,names,inputs,container,node,prefix,stop})
    enhanceChoice(country,stop)
    click(locate,async()=>{
      resetPicker()
      const previous=JSON.stringify(place(prefix))
      const sheet=container.closest('dialog')
      pending=true
      sheet?.addEventListener('close',stop,{once:true})
      help.textContent=t('正在获取大致位置…','Getting approximate location…')
      const fallback=t('暂时无法定位，请手动填写。','Location unavailable. Enter the area manually.')
      try{
        const result=await request('meetupArea')
        if(!pending || !current(locate) || previous!==JSON.stringify(place(prefix)))return
        const area=areaSuggestion(result)
        if(!area){
          help.textContent=({
            denied:t('未授权定位，可以手动填写，或在系统设置中允许大致位置。','Location permission denied. Enter manually or allow approximate location in Settings.'),
            disabled:t('系统定位已关闭，请手动填写或开启定位后重试。','Location is off. Enter manually or enable location and retry.'),
            timeout:t('系统暂未返回位置，请重试或手动填写。','No location received. Retry or enter manually.'),
            geocode_failed:t('已获得位置，但未能识别地名，请重试或手动填写。','Could not identify place names. Retry or enter manually.'),
            unsupported:t('此设备无法解析地名，请手动填写。','Place lookup is unavailable on this device. Enter manually.')
          })[result?.status]||fallback
          return
        }
        if(!area.city && (inputs.city.value || inputs.district.value)){
          help.textContent=t('未识别到城市，已保留原地区。','City unavailable. Kept your previous area.')
          return
        }
        for(const [key,input] of Object.entries(inputs))input.value=area[key]
        sync(false)
        if(filter && area.city){
          pending=false
          region=placeFields(area,true)
          close()
          await load()
          if(result.cached && !$('c2c').hidden)notify(t('已按最近 10 分钟内的定位筛选，请核对地区。','Filtered by a location from the last 10 minutes. Check your area.'))
          return
        }
        help.textContent=area.city?(result.cached?t('已用最近 10 分钟内的位置填写，请核对地区。','Used a location from the last 10 minutes. Check the suggested area.'):
          t('已填写，请核对地区。区县可以手动填写。','Check the suggested area. You can enter a district manually.')):
          t('已填写部分地区，请补充城市。','Partial area found. Enter the city manually.')
      }catch{if(pending && current(locate))help.textContent=fallback}
      finally{
        pending=false
        sheet?.removeEventListener('close',stop)
      }
    })
  }
  function place(prefix){
    return entriesToObject(['country','province','city','district'].map(key=>[key,value(prefix+key)]))
  }
  click('c2cRegion',()=>{
    sheet(t('筛选见面地区','Filter by meetup area'))
    const container=node('div','')
    regionInputs(container,region,'filter-',true)
    add(container)
    action(t('查看该地区','Apply'),()=>{
      region=placeFields(place('filter-'),true)
      close();return load()
    })

  })
  function listingCard(p){
    const card=node('article','','card')
    const head=node('div','','line'),foot=node('div','','line c2cFoot')
    const tag=node('b',title(p.side),'c2cSide')
    tag.dataset.side=p.side
    head.append(tag,node('span',location(p),'c2cPlace'))
    const expires=new Date(p.expires*1000).toLocaleString(locale(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
    foot.append(node('small',t(expires+' 下架','Expires '+expires)))
    const button=node('button',p.owner===localAccount()?t('管理','Manage'):t('查看详情','View details'),'soft')
    click(button,async()=>{
      const rev=revision
      const data=await request('c2cDetail',{id:p.id})
      if(rev===revision && current(button))showDetail(verifyListing(p,data))
    })
    foot.append(button)
    card.append(head,node('p',quantity(p)+' × '+amount(p.price)+' '+p.fiat),
      node('strong',sum(p)),foot)
    return card
  }
  function paintList(){
    const mine=mode==='mine'
    $('c2cNew').disabled=!localAccount()
    $('c2cReadOnly').hidden=!!localAccount()
    $('c2cRegion').disabled=mine
    write('c2cLocation',mine?t('全部地区','All areas'):location(region)||t('全部地区','All areas'))
    $('c2cFilters').hidden=mine
    for(const b of document.querySelectorAll('[data-list]'))b.setAttribute('aria-pressed',String(b.dataset.list===mode))
    write('c2cHeading',mine?t('我的发布','My posts'):t('最新发布','Latest listings'))
  }
  async function load(more=false){
    const rev=++revision,items=$('c2cItems')
    if(!more){items.replaceChildren();next=null;$('notice').hidden=true}
    paintList()
    $('c2cMore').hidden=true
    $('c2cStatus').hidden=false
    write('c2cStatus',t('正在查询…','Loading…'))
    try{
      const filters=mode==='mine'?{owner:postingOwner()}:{...region,fiat:value('c2cFiatFilter')}
      filters.asset=listingAsset
      const params=entriesToObject(Object.entries(filters).filter(([,v])=>v))
      if(more)params.before=next
      const data=await request('c2cList',params)
      if(rev!==revision)return
      if(!Array.isArray(data.items)||data.items.length>20||!(data.next===null||Number.isSafeInteger(data.next)))throw Error(t('请刷新重试','Please refresh.'))
      const cards=data.items.map(checkListing).map(listingCard)
      items.append(...cards)
      next=data.next
      $('c2cMore').hidden=!next
      $('c2cStatus').hidden=!!items.childElementCount
      write('c2cStatus',mode==='mine'?t('还没有发布信息。','You have no active posts.'):t('暂无符合条件的信息。可以调整筛选或发布自己的信息。','No matches. Change your filters or post a listing.'))
    }catch(e){
      if(rev!==revision)return
      write('c2cStatus',e.message)
      $('c2cMore').hidden=!more
    }
  }
  for(const b of document.querySelectorAll('[data-list]'))click(b,()=>{mode=b.dataset.list;return load()})
  $('c2cFiatFilter').onchange=()=>load()
  click('c2cRefresh',()=>load())
  click('c2cMore',()=>load(true))
  function renderQuote(){
    const sell=side==='sell',fiat=value('c2cFiat')
    for(const b of document.querySelectorAll('[data-offer]'))b.setAttribute('aria-pressed',String(b.dataset.offer===side))
    write('c2cAssetLabel',sell?t('出售资产','Asset to sell'):t('求购资产','Asset to buy'))
    write('c2cFiatLabel',sell?t('当面收款货币','Receive in person'):t('当面付款货币','Pay in person'))
    write('c2cQtyLabel',t('数量 · ','Quantity · ')+assetLabel())
    write('c2cPriceLabel',t('每单位价格 · ','Unit price · ')+fiatLabel(fiat))
    $('c2cCapacity').hidden=!sell
    const problem=sell && funds!==undefined?sellLimit(funds,owner,value('c2cQty')):''
    write('c2cFunds',funds?t('可出售 ','Available to sell ')+amount(funds.available)+' '+listingAsset:
      funds===null?t('查询失败','Balance unavailable'):t('查询中…','Loading…'))
    write('c2cListed',funds?t('已扣除在售数量 ','Excludes active sales of ')+amount(funds.listed)+' '+listingAsset:'')
    $('c2cLimit').hidden=!problem
    write('c2cLimit',problem)
    $('c2cReload').disabled=funds===undefined || reviewing
    $('c2cReview').disabled=reviewing || !localAccount() || (sell && (!funds || !!problem))
    write('c2cTotalLabel',sell?t('当面应收','To receive'):t('当面应付','To pay'))
    let result='—'
    try{result=priceQuote(value('c2cQty'),value('c2cPrice')).sum}catch{}
    write('c2cTotal',result+' '+fiat)
    $('c2cError').hidden=true
  }
  async function refreshCapacity(){
    if(!editing || side!=='sell')return
    const seq=++fundsRead
    funds=undefined
    renderQuote()
    try{
      const response=await request('c2cSellable',{owner:postingOwner()})
      if(seq===fundsRead)funds=sellCapacity(response,owner)
    }catch{if(seq===fundsRead)funds=null}
    if(seq===fundsRead)renderQuote()
  }
  $('c2cReload').onclick=refreshCapacity
  function contactLabel(){
    const method=value('c2cMethod')
    write('c2cContactLabel',({wechat:t('微信号','WeChat ID'),telegram:t('Telegram 用户名','Telegram username'),phone:t('电话号码（含区号）','Phone with country code')})[method])
    $('c2cContact').inputMode=method==='phone'?'tel':'text'
  }
  function paintEditor(saved){
    const method=value('c2cMethod')
    $('c2cMethod').replaceChildren(...Object.entries(methods()).map(([key,name])=>new Option(name,key)))
    if(method)$('c2cMethod').value=method
    $('c2cPlaces').replaceChildren()
    regionInputs($('c2cPlaces'),saved,'post-')
    contactLabel();renderQuote()
  }
  function editor(on){
    cancelLookup()
    cancelLookup=()=>{}
    fundsRead++
    reviewing=false
    editing=on
    $('c2cBrowse').hidden=on
    $('c2cEditor').hidden=!on
    $('c2c').scrollTop=0
    $('c2cContact').value=$('c2cQty').value=$('c2cPrice').value=''
    $('c2cPlaces').replaceChildren()
    funds=undefined
    revision++
  }
  click('c2cNew',()=>{
    owner=postingOwner()
    $('notice').hidden=true
    editor(true)
    side='sell'
    $('c2cFiat').value=value('c2cFiatFilter')||'USD'
    paintEditor(mode==='mine'?{}:region)
    if(side==='sell')refreshCapacity()
  })
  for(const b of document.querySelectorAll('[data-offer]'))click(b,()=>{
    if(side===b.dataset.offer)return
    side=b.dataset.offer
    fundsRead++
    if(side==='sell')refreshCapacity()
    else renderQuote()
  })
  $('c2cFiat').onchange=()=>{
    $('c2cPrice').value=''
    renderQuote()
  }
  for(const id of ['c2cQty','c2cPrice'])$(id).oninput=renderQuote
  $('c2cMethod').onchange=()=>{$('c2cContact').value='';contactLabel()}
  function terms(p){
    details(title(p.side),quantity(p))
    details(t('单价','Unit price'),amount(p.price)+' '+p.fiat)
    details(fiatLabel(p.fiat),sum(p))
    details(t('见面地区','Meetup area'),location(p))
    details(methods()[p.method],p.contact)
    add(node('small',t('发布人资产公钥','Poster’s asset public key')),node('p',publicAddress(p.owner),'key'))
  }
  function copied(marker,text){
    if(current(marker)){
      marker.className='micro'
      marker.textContent=text
      marker.scrollIntoView({block:'nearest'})
    }
  }
  async function post(operation,p,marker){
    const payload=listingPayload(operation,p)
    const {signature}=await request('walletAuthorize',{payload})
    if(!current(marker)||postingOwner()!==p.owner)return
    if(operation==='publish' && !marker.checked)return
    const signed={payload,signature}
    const publish=operation==='publish',rev=revision
    close()
    notify(t('提交中…','Submitting…'))
    let message
    try{
      const reply=await request(publish?'c2cPublish':'c2cWithdraw',signed)
      const sent=JSON.parse(signed.payload)
      if(reply.status!==(publish?'published':'withdrawn') || reply.id!==sent.id ||
          (publish && reply.expires!==sent.expires))
        throw Error(t('回执不匹配','Receipt mismatch.'))
      message=publish?t('发布成功','Posted'):t('已下架','Listing removed')
    }catch(e){
      if(rev===revision && publish && e.code==='c2c_balance_changed'){
        await refreshCapacity()
        if(rev===revision){notify(e.message);$('c2cCapacity').scrollIntoView({block:'center'})}
        return
      }
      message=e.message+t('。请先刷新我的发布。',' Check My posts before retrying.')
    }
    if(rev!==revision)return
    if(publish)editor(false)
    mode='mine'
    await load()
    if(!$('c2c').hidden)notify(message)
  }
  $('c2cReview').onclick=async()=>{
    if(reviewing || !editing || $('c2cReview').disabled)return
    cancelLookup()
    const rev=revision
    reviewing=true
    renderQuote()
    try{
      if(owner!==postingOwner())throw Error(t('请切回本机账户','Switch to your local account.'))
      if(side==='sell'){
        const seq=fundsRead+1
        await refreshCapacity()
        if(rev!==revision || seq!==fundsRead)return
        if(!funds || sellLimit(funds,owner,value('c2cQty'))){
          $('c2cCapacity').scrollIntoView({block:'center'})
          return
        }
      }
      const input={side,asset:listingAsset,fiat:value('c2cFiat'),value:value('c2cQty'),unitPrice:value('c2cPrice'),
        ...place('post-'),method:value('c2cMethod'),contact:value('c2cContact')}
      const p=draft(input,owner,funds)
      sheet(t('确认公开发布','Review public post'))
      terms(p)
      add(node('p',t('有效期 3 天（72 小时）。发布不会冻结或转移资产，双方自行约定当面交易。','Visible for 3 days (72 hours). Posting does not lock or send funds. Arrange the meetup directly.')))
      const ok=consent(t('我同意公开以上地区、联系方式、资产公钥和报价。','I agree to share this area, contact, asset public key and offer publicly.'))
      action(t('验证并发布','Verify and post'),async()=>{
        if(!ok.checked)throw Error(t('请先确认公开范围','Confirm what will be shared first.'))
        reviewing=true
        renderQuote()
        try{await post('publish',p,ok)}
        finally{if(rev===revision){reviewing=false;renderQuote()}}
      })
    }catch(e){
      if(rev===revision){write('c2cError',e.message);$('c2cError').hidden=false;$('c2cError').scrollIntoView({block:'nearest'})}
    }finally{
      if(rev===revision){
        reviewing=false
        const visible=!$('c2cError').hidden
        renderQuote()
        $('c2cError').hidden=!visible
      }
    }
  }
  function showDetail(p){
    sheet(label(p))
    terms(p)
    add(node('small',t('下架时间 ','Expires ')+time(p.expires)))
    const mine=localAccount()===p.owner
    if(!mine)action(t('复制联系方式','Copy contact'),async()=>{
      const marker=mark()
      await request('copyContact',{contact:p.contact})
      copied(marker,t('联系方式已复制','Contact copied'))
    },'soft')
    if((mine && p.side==='sell')||(!mine && p.side==='buy')){
      add(node('p',t('只在当面核实全款到账后转账。请核对买方公钥，不要仅凭付款截图操作。','Verify full payment in person and check the buyer’s key. Do not rely on a screenshot.')))
      action(t('已当面收款，核对转账','Payment received · Review transfer'),()=>preparePayment(p))
    }else if(!mine){
      add(node('p',t('先联系卖家，约在公共场所当面交易。不要提前付款。','Contact the seller and meet in a public place. Never pay in advance.')))
      action(t('复制我的收款公钥','Copy my receiving key'),async()=>{
        const marker=mark()
        await request('copyPublicKey',{key:publicAddress(requireOwner())})
        copied(marker,t('公钥已复制','Public key copied'))
      })
    }
    if(mine)action(t('下架信息','Remove listing'),()=>{
      sheet(t('确认下架？','Remove this listing?'))
      details(label(p),sum(p))
      add(node('p',t('下架后其他人将无法查看这条信息。此操作不会转账。','Others will no longer see this post. No funds will be sent.')))
      return action(t('验证并下架','Verify and remove'),()=>post('withdraw',p,mark()))
    },'soft')
  }
  function preparePayment(p){
    const pub=requireOwner()
    assertLive(p)
    sheet(t('当面收款核对','Verify in-person payment'))
    details(t('应收','Payment due'),sum(p))
    details(t('转出','Send'),quantity(p))
    let input
    if(p.side==='buy'){
      add(node('small',t('买家资产公钥','Buyer’s asset public key')),node('p',publicAddress(p.owner),'key'))
    }else{
      input=field(t('买家资产公钥','Buyer’s asset public key'),'PUB_K1_…')
      add(node('small',t('转账成功后会同时申请下架这条卖单。','After a successful transfer we will also request removal of this listing.')))
    }
    const ok=consent(t('我已当面收齐款项，并和买家核对了收款公钥。','I received full payment in person and checked the key with the buyer.'))
    action(t('核对转账','Review transfer'),async()=>{
      if(!ok.checked)throw Error(t('请先核实收款和买家公钥','Verify payment and the buyer’s key first.'))
      const d=transferDraft(p,pub,input?input.value:p.owner)
      const latest=verifyListing(p,await request('c2cDetail',{id:p.id}))
      if(!current(ok)||!ok.checked || pub!==requireOwner() || (input && transferDraft(p,pub,input.value).to!==d.to))return
      await reviewTransfer(d,ok,latest)
    })
  }
  function back(){
    if(editing){editor(false);return load()}
    show('assets')
  }
  click('c2cCancel',back)
  click('openC2c',()=>show('c2c'))
  return {
    back,
    enter(){mode='all';names=regionNames(regionLabels);editor(false);return load()},
    leave(){editor(false)},
    language(){names=regionNames(regionLabels);if(editing)paintEditor(place('post-'));else load()}
  }
}
