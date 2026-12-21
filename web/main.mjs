import {accountFunds,paymentState} from './funds.mjs'
import {generateWallet, backup, importKey, address, units, amount, checkIntent, signIntent} from './wallet.mjs'
const $=id=>document.getElementById(id), dialog=document.querySelector('dialog')
const callbacks=new Map()
let id=0, state, history=[], page='chat', busy=false, tick, secretView=false, timer, quote=null, side='buy', historyQueue=Promise.resolve()
window.receive=(n,json)=>{
  const job=callbacks.get(n)
  callbacks.delete(n)
  if(!job)return
  const r=JSON.parse(json)
  r.error?job.reject(Error(r.error)):job.resolve(r.value)
}
function request(op,payload={}) {
  return new Promise((resolve,reject)=>{
    callbacks.set(++id,{resolve,reject})
    Host.request(id,op,JSON.stringify(payload))
  })
}
function node(tag,text,cls) {
  const e=document.createElement(tag)
  e.textContent=text
  if(cls)e.className=cls
  return e
}
function notify(text) {
  clearTimeout(timer)
  $('notice').hidden=false
  $('notice').textContent=text
  timer=setTimeout(()=>$('notice').hidden=true,4200)
}
function error(e){
  const message=e.message||'暂时无法完成，请重试'
  if(dialog.open) {
    $('error').textContent=message
    $('error').scrollIntoView({block:'nearest'})
  } else notify(message)
}
function click(el,fn) {
  if(typeof el==='string')el=$(el)
  el.onclick=async()=>{
    if(el.disabled)return
    el.disabled=true
    try {await fn()} catch(e){error(e)}
    finally {el.disabled=false}
  }
}
const stat=(label,value)=>{
  const row=node('div','','line stat')
  row.append(node('span',label),node('b',value))
  return row
}
function close(){
  dialog.close()
  secretView=false
  Host.protect(false)
  $('form').replaceChildren()
}
function sheet(title,secret=false) {
  $('heading').textContent=title
  const err=node('p','','err')
  err.id='error'
  err.setAttribute('role','alert')
  $('form').replaceChildren(err)
  secretView=secret
  Host.protect(secret)
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
function add(...els){$('error').before(...els)}
function action(label,fn,cls='') {
  const b=node('button',label,cls)
  click(b,fn); add(b)
}
function field(label,placeholder='',value='',type='text'){
  const input=node('input','')
  input.id='field'+(++id)
  const l=node('label',label)
  l.htmlFor=input.id
  input.value=value
  input.type=type; input.placeholder=placeholder; input.autocomplete='off'
  input.spellcheck=false
  add(l,input);return input
}
window.lockPrivate=()=>{if(secretView)close()}
window.handleBack=()=>{
  if(dialog.open){close();return true}
  if(page!=='chat'){show('chat');return true}
  return false
}
dialog.addEventListener('cancel',e=>{e.preventDefault();close()})
click('close',close)
function settings() {
  sheet('连接大模型',true)
  add(node('p','支持 OpenAI 兼容接口。消息仅发送给你选择的服务。'))
  const url=field('服务地址','https://…/v1',state.settings.url,'url')
  const model=field('模型名称','输入模型名称',state.settings.model)
  const key=field('API Key',state.settings.ready?'留空沿用当前地址的密钥':'仅加密保存在本机','','password')
  const save=async(remove)=>{
    if(busy)throw Error('请等待回复完成')
    state.settings=await request('settings',{url:url.value,model:model.value,key:key.value,remove})
    close(); drawChat(); notify(remove?'已清除密钥':'已保存')
  }
  action('保存',()=>save(false))
  if(state.settings.ready)action('清除密钥',()=>save(true),'soft')
}
function drawChat() {
  const ready=state.settings.ready
  document.querySelector('.intro').hidden=!!history.length
  $('tip').textContent=ready?state.settings.model+' · 支持连续对话':'连接大模型，开始你的第一段对话。'
  $('configure').hidden=ready
  $('clear').hidden=!history.length
  $('turns').replaceChildren(...history.map(m=>node('div',m.content,'bubble '+m.role)))
  if(busy)$('turns').append(node('div','正在回复…','bubble'))
  $('messages').scrollTop=$('messages').scrollHeight
}
function saveHistory() {
  history=history.slice(-40)
  while(JSON.stringify(history).length>440000 && history.length>1) history.shift()
  const items=history.slice()
  historyQueue=historyQueue.catch(()=>{}).then(()=>request('history',{items}))
  return historyQueue
}
click('send',async()=>{
  if(!state.settings.ready)return settings()
  const content=$('input').value.trim()
  if(!content || busy)return
  if(content.length>=48 && content.length<=52){
    let priv=false; try { importKey(content);priv=true }catch{}
    if(priv)throw Error('不能将资产私钥发送给模型')
  }
  history.push({role:'user',content})
  $('input').value=''; $('input').style.height=''
  busy=true;drawChat()
  try {
    const answer=await request('chat',{messages:history.slice(-19)})
    history.push({role:'assistant',content:answer})
  }catch(e){
    history.pop()
    if(!$('input').value)$('input').value=content
    throw e
  }finally {busy=false;drawChat();await saveHistory()}
})
$('input').oninput=()=>{const el=$('input');el.style.height='auto';el.style.height=el.scrollHeight+'px'}
click('configure',settings)
click('clear',()=>{
  if(busy)throw Error('请等待回复完成')
  sheet('清空对话？')
  add(node('p','本机保存的对话将被删除。资产账户和模型设置会保留。'))
  action('确认清空',async()=>{history=[];await saveHistory();drawChat();close()})
})
const short=s=>s.slice(0,8)+'…'+s.slice(-6)
const time=t=>new Date(t*1000).toLocaleString('zh-CN',{hour12:false})
const trim=x=>String(x).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
async function pick(pub) {
  await request('watch',{pub});state.address=pub;close();show('assets')
}
function accounts(){
  sheet('资产账户')
  if(state.owner){
    add(node('p','本机账户','micro'),node('p',state.owner,'key'))
    action('使用本机账户',()=>pick(state.owner))
  }else{
    action('创建本机账户',()=>create(false))
    action('导入已有账户',()=>create(true),'soft')
  }
  const watch=field('查看其他地址','输入完整资产公钥')
  action('仅查看余额与流水',()=>pick(address(watch.value.trim())),'soft')
}
function create(recover,thenEnable=false) {
  sheet(recover?'导入资产账户':'创建本机账户',recover)
  add(node('p','私钥加密保存在本机。请设置锁屏密码并备份私钥。卸载或清除数据会丢失未备份的私钥和设备身份。'))
  if(thenEnable)add(node('p','将生成模拟芯片并提交设备指纹和公钥，自动加入 NNI。每台设备限一个奖励身份，权重为真实芯片的 1/100。'))
  const key=recover?field('资产私钥','仅用于本机签名','','password'):null
  action(thenEnable?'创建并开启心跳':recover?'确认导入':'确认创建',async()=>{
    const wallet=recover?importKey(key.value.trim()):generateWallet()
    await request('wallet',wallet)
    state.owner=state.address=wallet.pub
    close()
    if(thenEnable)await enable()
    else show('assets')
  })
}
click('accounts',accounts)
click('copy',()=>{if(state.address){Host.copyAddress(state.address);notify('资产公钥已复制')}})
click('manage',()=>{
  if(!state.owner)return accounts()
  sheet('本机账户')
  add(node('p',state.owner,'key'),node('p','请在安全环境中手抄备份，任何人取得私钥后都能使用你的资产。请勿把私钥发给他人或模型。'))
  action('验证身份并查看私钥',async()=>{
    const secret=await request('unlock')
    sheet('备份私钥',true)
    add(node('p','请离线保存，离开应用后会自动隐藏。'),node('p',backup(secret),'key'))
    action('已记录，隐藏私钥',close)
  })
})
let seq=0, lastRead=0, reading=false
function refreshVisible() {
  if(!state || dialog.open || document.hidden) return
  if(page==='bancor'){
    if(Date.now()-lastFundsRead>4000)loadFunds()
    return
  }
  if(page!=='assets' || reading || !state.address) return
  if(Date.now()-lastRead>4000)balance(true).catch(error)
}
window.resumeAssets=refreshVisible
document.addEventListener('visibilitychange',refreshVisible)
async function balance(silent=false){
  const pub=state.address, rev=++seq
  lastRead=Date.now()
  reading=!!pub
  $('address').textContent=pub?(pub===state.owner?'本机 · ':'只读 · ')+short(pub):'还没有资产账户'
  $('copy').hidden=!pub
  $('manage').textContent=state.owner?'账户与备份':'创建或导入账户'
  $('transfer').disabled=!pub || state.owner!==pub
  if(!silent){
    $('history').replaceChildren()
    $('aic').textContent=$('usd').textContent='—'
    $('balanceStatus').textContent=pub?'查询中…':'创建本机账户，或输入公钥查看资产。'
  }
  if(!pub)return
  try{
    const b=await request('balance',{pub})
    if(rev!==seq)return
    $('aic').textContent=trim(b.account.aic_balance)
    $('usd').textContent=trim(b.account.usd_balance)
    $('balanceStatus').textContent='已更新 · '+new Date().toLocaleTimeString()
    $('history').replaceChildren()
    const list=b.activity.transactions
    if(!list.length)$('history').append(node('p','还没有资产流水'))
    for(const entry of list) {
      const title=({heartbeat_reward_credit:'心跳奖励',asset_transfer:'转账',bancor_buy:'买入',bancor_sell:'卖出'})[entry.transaction_kind]||'账户变动'
      const rows=entry.flows.filter(x=>x.from?.address===pub||x.to?.address===pub)
      const item=node('div','','line')
      const detail=node('div',title)
      if(entry.created_at_unix)detail.append(node('div',time(entry.created_at_unix),'micro'))
      if(entry.memo)detail.append(node('small',entry.memo))
      item.append(detail,node('b',rows.map(x=>(x.to?.address===pub?'+':'−')+trim(x.amount)+' '+x.asset).join(' / ')))
      $('history').append(item)
    }
  }catch(e){if(rev===seq)$('balanceStatus').textContent=(silent?'刷新失败，显示上次余额。':'')+e.message}
  finally{if(rev===seq)reading=false}
}
click('alerts',()=>Host.alerts())
function paintPulse(d) {
  $('alerts').hidden=!d.active||!Host.needsAlerts()
  state.pulse=d
  $('online').textContent=!d.active?'已停止':d.time && Date.now()/1000-d.time<600?'运行中':'等待确认'
  $('pulseStatus').textContent=d.active?(d.message||'正在发送首次心跳'):'开启后在后台定期发送心跳，模拟芯片的奖励权重为真实芯片的 1/100。'
  $('last').textContent=d.time?'最近确认 '+time(d.time)+' · 累计 '+d.count+' 次':''
  $('toggle').textContent=d.active?'停止心跳':'开启心跳奖励'
}
async function enable() {
  $('toggle').disabled=true
  $('pulseStatus').textContent='正在验证手机身份…'
  try {
    if(!state.pulse.bound)await request('bind')
    await request('start')
    paintPulse(await request('pulse'));await balance()
  } catch(e){$('pulseStatus').textContent=e.message;throw e} finally {$('toggle').disabled=false}
}
click('toggle',async()=>{
  if(state.pulse.active){await request('stop');notify('正在停止心跳');return}
  if(!state.owner)return create(false,true)
  if(state.pulse.bound)return enable()
  sheet('开启心跳奖励')
  add(node('p','将本机模拟芯片与 '+short(state.owner)+' 绑定，自动申请加入白名单。每台设备只允许一个奖励身份。'))
  action('绑定并开启',async()=>{close();await enable()})
})
click('refresh',balance)
function requireOwner(){
  if(!state.owner)throw Error('请先在资产页创建或导入本机账户')
  if(state.address!==state.owner)throw Error('当前是只读地址，请先切换到本机账户')
  return state.owner
}
function confirm(c,d){
  const p=checkIntent(c,d), trade=d.type==='trade'
  sheet(trade?'确认兑换':'确认转账')
  add(node('small','资产账户'),node('p',d.pub,'key'))
  if(trade){
    const [input,output]=d.side==='buy'?['USD','AIC']:['AIC','USD']
    add(stat('支付',amount(p.input_units)+' '+input),stat('手续费（已含）',amount(p.quoted_fee_units)+' '+input),
        stat('预计收到',amount(p.quoted_output_units)+' '+output),stat('最少收到',amount(p.min_output_units)+' '+output))
  }else{
    add(node('small','收款地址'),node('p',d.to,'key'),stat('转账金额',amount(p.amount_units)+' '+p.asset),node('p','备注 '+(p.memo||'无')))
  }
  add(node('p','有效至 '+time(p.expires_at_unix)+'。完成后无法撤销。','micro'))
  action('验证并确认',async()=>{
    const secret=await request('unlock')
    if(!dialog.open || requireOwner()!==d.pub)throw Error('确认已失效')
    const payload=signIntent(c,d,secret)
    close()
    notify('正在提交，请勿重复操作')
    try{
      const r=await request(trade?'confirmTrade':'confirmTransfer',payload)
      if(trade?(r.status!=='bancor_trade_completed'||r.trade.quote_id!==p.quote_id):
          (r.status!=='asset_transfer_completed'||r.transfer.transfer_id!==p.transfer_id)) throw Error('回执不匹配')
      show('assets')
      notify(trade?'兑换已完成':'转账已完成')
    }catch(e){notify(e.message+'。请先核对资产流水，避免重复提交。')}
  })
}
click('transfer',()=>{
  const pub=requireOwner()
  sheet('发起转账')
  const to=field('收款地址','收款方资产公钥')
  const asset=node('select','')
  for(const s of ['AIC','USD'])asset.append(node('option',s))
  add(node('label','转出资产'),asset)
  const input=field('金额','0.00');input.inputMode='decimal'
  const memo=field('备注（选填）','将出现在公开流水中')
  action('核对转账',async()=>{
    const d={type:'transfer',pub,to:address(to.value.trim()),asset:asset.value,value:input.value,memo:memo.value.trim()}
    if(d.pub===d.to)throw Error('收款地址与当前账户相同')
    if(new TextEncoder().encode(d.memo).length>256)throw Error('备注过长')
    const c=await request('transfer',{request_id:crypto.randomUUID(),authorization_mode:'asset_owner',
      from_asset_owner_pubkey:pub,to_asset_owner_pubkey:d.to,asset:d.asset,amount:amount(units(d.value)),
      signing_payload_schema_version:2,memo:d.memo})
    if(input.isConnected)confirm(c,d)
  })
})
let funds=null, fundsError='', fundsSeq=0, lastFundsRead=0, previewBusy=false, draftVersion=0
function renderFunds(){
  const pub=state.address, owner=state.owner
  const info=paymentState({pub,owner,funds,side,value:$('pay').value,error:fundsError})
  $('tradeAccount').textContent=pub?(pub===owner?'本机 · ':'只读 · ')+short(pub):''
  $('fundsLabel').textContent=pub && pub!==owner?'查看余额':side==='sell'?'可卖出':'可用余额'
  $('available').textContent=info.display
  $('fundsHint').hidden=!info.hint
  $('fundsHint').textContent=info.hint
  $('maxPay').disabled=!info.max || previewBusy
  $('preview').disabled=previewBusy || (!!quote && !info.canTrade)
  return info
}
async function loadFunds(){
  const pub=state.address, seq=++fundsSeq
  lastFundsRead=Date.now()
  if(funds?.pub!==pub)funds=null
  fundsError=''
  renderFunds()
  if(!pub)return
  try{
    const b=await request('balance',{pub})
    if(fundsSeq!==seq || page!=='bancor' || pub!==state.address)return
    funds=accountFunds(b.account,pub)
  }catch(e){
    if(fundsSeq!==seq || page!=='bancor' || pub!==state.address)return
    funds=null
    fundsError=e.message||'余额查询失败'
  }
  return renderFunds()
}
function refreshBancor(){
  loadFunds()
  return market()
}
$('maxPay').onclick=()=>{
  const max=renderFunds().max
  if(!max || previewBusy)return
  $('pay').value=max
  resetQuote()
}
function resetQuote(){
  draftVersion++
  quote=null;$('quote').replaceChildren();$('preview').textContent='查看报价'
  renderFunds()
}
function choose(s) {
  if(side===s)return
  side=s
  for(const name of ['buy','sell'])$(name).classList.toggle('on',name===s)
  $('payLabel').textContent='支付 '+(s==='buy'?'USD':'AIC')
  $('pay').value=''
  resetQuote()
  if(Date.now()-lastFundsRead>4000 || fundsError)loadFunds()
}
$('pay').oninput=resetQuote
for(const name of ['buy','sell'])click(name,()=>choose(name))
async function market(){
  resetQuote()
  const p=await request('market')
  $('price').textContent=trim(p.marginal_price_usd_per_aic)+' USD'
  $('trend').textContent=p.daily_marginal_price.change_percent+'% 今日'
  $('reserves').replaceChildren(node('span',trim(p.aic_reserve)+' AIC'),node('span',trim(p.usd_reserve)+' USD'))
  $('tradeHint').textContent='手续费 '+(p.fee_bps/100)+'%  ·  滑点保护 0.5%'
  $('spark').setAttribute('d','')
  const data=await request('candles').catch(()=>null)
  const points=(data?.candles||[]).map(v=>Number(v.close)).filter(Number.isFinite)
  $('plot').toggleAttribute('hidden',points.length<2)
  $('chartHint').textContent=points.length<2?'每枚 AIC 的池内价格 · 近 24 小时暂无走势':'每枚 AIC 的池内价格 · 近 24 小时'
  if(points.length>1){
    const min=Math.min(...points),delta=Math.max(...points)-min
    $('spark').setAttribute('d',points.map((x,i)=>(i?'L':'M')+(i*320/(points.length-1))+','+(delta?70-64*(x-min)/delta:38)).join(' '))
  }
}
$('preview').onclick=async()=>{
  if(previewBusy)return
  previewBusy=true
  renderFunds()
  try {await previewTrade()}catch(e){error(e)}
  finally{previewBusy=false;renderFunds()}
}
async function previewTrade(){
  const version=draftVersion
  const input=amount(units($('pay').value)), buy=side==='buy'
  const body={side,input_amount:input,slippage_bps:50}
  if(!quote){
    const q=await request('quote',body)
    if(version!==draftVersion || page!=='bancor')return
    if(q.side!==side || q.input_units!==units(input) || BigInt(q.min_output_units)<=0n)throw Error('报价异常，请刷新')
    quote=q
    const out=buy?' AIC':' USD'
    $('quote').replaceChildren(stat('预计收到',amount(q.output_units)+out),stat('手续费',amount(q.fee_units)+(buy?' USD':' AIC')),
      stat('最少收到',amount(q.min_output_units)+out),stat('价格影响',(q.price_impact_bps/100)+'%'))
    $('preview').textContent='核对兑换'
    $('quote').scrollIntoView({block:'nearest'})
    return
  }
  const pub=requireOwner(),current=quote
  const available=await loadFunds()
  if(version!==draftVersion || page!=='bancor' || !available?.canTrade)return
  const d={type:'trade',side,pub,value:input,minimum:current.min_output_units,fee:current.fee_bps}
  const c=await request('trade',{...body,asset_owner_pubkey:pub,authorization_mode:'asset_owner'})
  if(current===quote && page==='bancor' && version===draftVersion){
    resetQuote()
    confirm(c,d)
  }
}
function show(next) {
  page=next
  fundsSeq++
  draftVersion++
  clearInterval(tick)
  for(const btn of document.querySelectorAll('nav button')){
    const selected=next===btn.dataset.tab
    $(btn.dataset.tab).hidden=!selected
    btn.classList.toggle('on',selected)
  }
  $('title').textContent=next==='chat'?state.name:next==='assets'?'NNI 资产':'Bancor'
  $('top').textContent=next==='chat'?'模型设置':next==='assets'?'刷新余额':'刷新'
  click('top',next==='chat'?settings:next==='assets'?balance:refreshBancor)
  if(next==='chat')drawChat()
  if(next==='bancor'){
    funds=null
    refreshBancor().catch(error)
    tick=setInterval(()=>{if(Date.now()-lastFundsRead>=60000)refreshVisible()},5000)
  }
  if(next==='assets'){
    paintPulse(state.pulse);balance()
    const refresh=()=>request('pulse').then(paintPulse).catch(error)
    refresh()
    tick=setInterval(()=>{
      if(document.hidden)return
      refresh()
      if(Date.now()-lastRead>=60000)refreshVisible()
    },3500)
  }
}
async function init(){
  state=await request('init')
  history=JSON.parse(state.history||'[]')
  for(const b of document.querySelectorAll('nav button'))click(b,()=>show(b.dataset.tab))
  show(page)
}
init().catch(error)
