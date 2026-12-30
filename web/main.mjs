import {setupCandleChart} from './candle-chart.mjs'
import {dismissChoice,enhanceChoice} from './choice-sheet.mjs'
import {prepareWebView,requestId} from './compat.mjs'
import regionLabels from '../out/region-labels.json'
import placeData from '../out/places.json'
import {setupC2C} from './c2c-page.mjs'
import {listingPayload,assertLive} from './c2c.mjs'
import {sampleQuestions} from './chat-suggestions.mjs'
import {markTurns,modelHistory,withoutMessage} from './chat-history.mjs'
import {t,locale,setLanguage} from './i18n.mjs'
import {agentTurn} from './nni-agent.mjs'
import {setupUpdates} from './updates.mjs'
import {setupChecks} from './checks.mjs'
import {setupWakeGuide} from './wake.mjs'
import {createBoard,pulsePhase} from './pulse.mjs'
import {accountFunds,marketReserves,paymentState,poolRule} from './funds.mjs'
import {containsBackup,publicAddress, deviceFormats, address, units, amount, checkIntent} from './wallet.mjs'
prepareWebView()
const $=id=>document.getElementById(id), dialog=document.querySelector('dialog')
const callbacks=new Map()
let id=0, state, history=[], page='chat', busy=false, tick, secretView=false, timer, quote=null, side='buy', historyQueue=Promise.resolve()
window.receive=(n,json)=>{
  const job=callbacks.get(n)
  callbacks.delete(n)
  if(!job)return
  const r=JSON.parse(json)
  r.error?job.reject(Object.assign(Error(r.error),{code:r.error_code})):job.resolve(r.value)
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
  const message=e.message||t('暂时无法完成，请重试','Unable to finish. Please try again.')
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
  dismissChoice()
  dialog.close()
  secretView=false
  Host.protect(false)
  $('form').replaceChildren()
}
function sheet(title,secret=false) {
  dismissChoice()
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
window.lockPrivate=()=>{hideSuggestions();if(secretView)close()}
window.handleBack=()=>{
  if(dismissChoice())return true
  if(dialog.open){close();return true}
  if(page==='c2c'){c2c.back();return true}
  if(page!=='chat'){show('chat');return true}
  return false
}
dialog.addEventListener('cancel',e=>{e.preventDefault();close()})
click('close',close)
function settings() {
  sheet(t('连接大模型','Set up a model'),true)
  if(!state.nodes.lab && !state.settings.relay){
    add(node('p',quotaHelp()))
    action(t('一键配置 LLM','Set up LLM in one tap'),async()=>{
      if(relayBusy)return
      const form=$('form').firstElementChild
      await loadQuota(true)
      if(!dialog.open || form!==$('form').firstElementChild)return
      if(quotaError)throw Error(quotaError)
      if(state.settings.relay && secretView)close()
    },'soft')
  }
  if(state.settings.relay){
    add(node('p',t('正在使用本机 LLM 额度。保存自定义模型会切换到自己的 API Key。','Device allowance is active. Saving a custom model switches to your own API key.')))
    action(t('停用本机额度','Stop using device allowance'),async()=>{
      if(busy || relayBusy)throw Error(t('请等待当前操作完成','Wait for the current operation to finish.'))
      state.settings=await request('relayDisable')
      usage=null
      close();drawChat();paintNodes()
    },'soft')
  }
  add(node('p',t('支持 OpenAI 兼容接口。消息仅发送给你选择的服务。','Use an OpenAI-compatible endpoint. Messages go only to the service you choose.')))
  const url=field(t('服务地址','Service URL'),'https://…/v1',state.settings.url,'url')
  const model=field(t('模型名称','Model name'),t('输入模型名称','Enter the model name'),state.settings.model)
  const key=field('API Key',state.settings.directReady?t('留空沿用当前地址的密钥','Leave blank to keep the key for this URL'):t('仅加密保存在本机','Encrypted on this device only'),'','password')
  const save=async(remove)=>{
    if(busy || relayBusy)throw Error(t('请等待当前操作完成','Wait for the current operation to finish.'))
    usage=null
    state.settings=await request('settings',{url:url.value,model:model.value,key:key.value,remove})
    close(); drawChat(); paintNodes(); notify(remove?t('已清除密钥','API key removed'):t('已保存','Saved'))
  }
  action(t('保存','Save'),()=>save(false))
  if(state.settings.directReady)action(t('清除密钥','Remove API key'),()=>save(true),'soft')
}
let savingMedia=false
const sendIcon=$('send').firstElementChild
function shareHint(){
  const source=Host.localMediaHost($('input').value)
  const local=source && source!=='multiple' && source!=='invitation'
  $('shareHint').hidden=!source
  $('shareHint').textContent=!source?'':source==='multiple'?t('一次请发一条媒体链接。','Send one media link at a time.'):
    source==='invitation'?t('旧版邀请已停用，请在设置中查看媒体任务。','Old invitations are retired. See media tasks in Settings.'):
    source+t(' · 仅下载到本机，不发送给模型。请仅保存已获授权的内容。',' · Saves here only. No model request. Save only authorized content.')
  $('send').classList.toggle('local',!!local)
  if(local)$('send').textContent=t('保存','Save')
  else $('send').replaceChildren(sendIcon)
  $('send').setAttribute('aria-label',local?t('保存到本机','Save on this phone'):t('发送','Send'))
  return source
}
function localResult(r){
  let text=''
  if(r.saved){
    const size=r.bytes>=1000000?(r.bytes/1000000).toFixed(2)+' MB':Math.ceil(r.bytes/1000)+' KB'
    text=t('已保存 ','Saved ')+r.saved+' / '+r.total+t(' 个文件',' files')+' · '+size+'\n'+
      (r.gallery?t('请在相册中查看。','Check your gallery.'):t('文件位于应用专属目录。','Files are in app storage.'))
  }
  const reasons={
    busy:t('另一项下载正在进行，请稍后再试。','Another download is in progress. Try again later.'),
    unavailable:t('没有找到公开原文件。作品可能需要登录或不支持此格式。','No public original found. The post may require login or use an unsupported format.'),
    tooLarge:t('文件超出下载上限。每次最多 '+state.taskMB+' MB，单张图片最多 '+state.imageMB+' MB。','Size limit exceeded. Up to '+state.taskMB+' MB per task and '+state.imageMB+' MB per image.'),
    stopped:t('下载已停止。','Download stopped.'),
    partial:t('部分文件未能保存。','Some files could not be saved.'),
    failed:t('下载未完成，请检查网络、链接和存储空间。','Download incomplete. Check the network, link and free space.')
  }
  return [text,reasons[r.status]].filter(Boolean).join('\n')
}
async function saveShare(content){
  history.push({role:'user',local:true,content})
  $('input').value='';$('input').style.height='';shareHint()
  busy=savingMedia=true
  drawChat()
  try{
    const result=await request('saveLocal',{share:content})
    history.push({role:'assistant',local:true,content:localResult(result)})
  }catch(e){
    history.pop()
    if(!$('input').value)$('input').value=content
    shareHint()
    throw e
  }finally{
    busy=savingMedia=false
    drawChat()
    refreshMediaLog()
    await saveHistory()
  }
}
let deleting=false
async function deleteHistory(items){
  if(busy||deleting)return
  deleting=true
  const oldHeight=$('messages').scrollHeight,oldTop=$('messages').scrollTop
  try{
    await persistHistory(items)
    history=items
    nniContext=null
    close()
    drawChat()
    $('messages').scrollTop=Math.max(0,oldTop+$('messages').scrollHeight-oldHeight)
    notify(t('已从本机删除','Deleted from this phone'))
  }finally{deleting=false}
}
function messageMenu(m){
  if(busy||deleting||!history.includes(m))return
  sheet(t('删除本机消息？','Delete from this phone?'))
  add(node('p',t('删除后无法恢复，不会删除已下载的文件。','Deletion is permanent. Downloaded files are kept.')))
  action(t('仅删除这条消息','Delete this message'),()=>deleteHistory(withoutMessage(history,m,false)),'soft')
  if(history.some(x=>x!==m && x.turn===m.turn))
    action(t('删除这轮问答','Delete question and answer'),()=>deleteHistory(withoutMessage(history,m,true)),'soft')
  action(t('取消','Cancel'),close,'link')
}
function drawChat() {
  if(!busy)markTurns(history)
  const ready=state.settings.ready
  document.querySelector('.intro').hidden=!!history.length
  $('tip').textContent=ready?modelLabel()+t(' · 支持连续对话',' · Ready to chat'):t('连接大模型，开始你的第一段对话。','Connect a model to start your first conversation.')
  $('configure').hidden=ready
  $('clear').hidden=!history.length
  if(busy)hideSuggestions()
  $('emptyQuota').hidden=!(state.settings.relay && exhausted)
  $('turns').replaceChildren(...history.map(m=>{
    const item=node('div',m.content,'bubble '+m.role)
    if(m.observations){
      const details=node('details','')
      details.append(node('summary',t('查看 NNI 查询数据','View NNI source data')),node('div',m.observations))
      item.append(details)
    }
    const row=node('div','','messageRow'+(m.role==='user'?' outgoing':''))
    const more=node('button','⋯','messageOptions')
    more.setAttribute('aria-label',m.role==='user'?t('提问选项','Question options'):t('回答选项','Answer options'))
    more.disabled=busy
    click(more,()=>messageMenu(m))
    row.append(item,more)
    return row
  }))
  if(savingMedia){
    const status=node('div',t('正在本机解析并下载…','Downloading on this phone…'),'bubble saveProgress')
    const stop=node('button',t('停止','Stop'),'link')
    click(stop,()=>request('stopLocal'))
    status.append(stop)
    $('turns').append(status)
  }else if(busy)$('turns').append(node('div',chatStage==='reading'?t('正在查询 NNI…','Checking NNI…'):chatStage==='writing'?t('正在整理查询结果…','Preparing the answer…'):t('正在回复…','Replying…'),'bubble'))
  $('messages').scrollTop=$('messages').scrollHeight
}
function saveHistory() {
  history=history.slice(-40)
  while(JSON.stringify(history).length>440000 && history.length>1) history.shift()
  return persistHistory(history.slice())
}
function persistHistory(items){
  historyQueue=historyQueue.catch(()=>{}).then(()=>request('history',{items}))
  return historyQueue
}
let nniContext=null,chatStage='',exhausted=false
async function sendQuestion(content,typed){
  if(deleting||busy || (relayBusy&&!state.settings.relay))return
  if(!state.settings.ready)return settings()
  if(/(?:PVT_K1_|PUB_K1_|[A-Fa-f0-9]{64}|[1-9A-HJ-NP-Za-km-z]{48,52}(?![A-Za-z0-9]))/.test(content))
    throw Error(t('请移除密钥或完整公钥后再发送。','Remove credentials or full public keys before sending.'))
  if(state.settings.relay && exhausted){
    await loadQuota(false)
    if(exhausted){if(!$('input').value)$('input').value=content;drawChat();return}
  }
  const prior=modelHistory(history)
  if(typed){$('input').value='';$('input').style.height='';shareHint()}
  const turn={role:'user',content}
  history.push(turn)
  chatStage='';busy=true;drawChat()
  try{
    const result=await agentTurn({content,previous:nniContext,state,prior,request,stage:stage=>{chatStage=stage;drawChat()}})
    if(typeof result.answer!=='string'||!result.answer.trim())throw Error(t('未收到有效回答，请重试。','No valid response. Please retry.'))
    nniContext=result.context||null
    if(nniContext)turn.local=true
    history.push({role:'assistant',content:result.answer,...(nniContext?{local:true,observations:result.observations}:{})})
    exhausted=false
    paintQuota()
  }catch(e){
    history.pop()
    if(!$('input').value){$('input').value=content;shareHint()}
    if(e.code==='daily_quota'){exhausted=true;usage=null;paintQuota()}
    else throw e
  }finally{busy=false;chatStage='';drawChat();await saveHistory()}
}
function hideSuggestions(){
  $('suggestions').hidden=true
}
// Only an explicit tap may open this list. Focus can also be restored by Android.
$('input').onclick=()=>{
  if(!state||page!=='chat'||busy||deleting||$('input').value||(state.settings.relay&&exhausted))return
  const list=$('suggestions')
  const last=Array.from(list.children,el=>el.textContent)
  list.replaceChildren(...sampleQuestions(last,nniContext).map(question=>{
    const button=node('button',question,'soft')
    click(button,()=>{hideSuggestions();return sendQuestion(question,false)})
    return button
  }))
  list.hidden=false
}
document.addEventListener('click',event=>{
  if(event.target!==$('input'))hideSuggestions()
})
$('input').onblur=event=>{
  if(!$('suggestions').contains(event.relatedTarget))hideSuggestions()
}
$('suggestions').onmousedown=event=>event.preventDefault()
let chatHeight=innerHeight
window.addEventListener('resize',()=>{
  if(innerHeight>chatHeight+90)hideSuggestions()
  chatHeight=innerHeight
})
click('send',async()=>{
  const content=$('input').value.trim()
  if(!content || busy || deleting)return
  if(containsBackup(content))throw Error(t('不能将资产私钥发送给模型','You cannot send an asset private key to the model.'))
  const source=shareHint()
  if(source==='multiple' || source==='invitation')return
  if(source){nniContext=null;return saveShare(content)}
  await sendQuestion(content,true)
})
$('input').oninput=()=>{const el=$('input');el.style.height='auto';el.style.height=el.scrollHeight+'px';shareHint();hideSuggestions()}
click('configure',settings)
click('modelSettings',settings)
click('ownModel',settings)
click('ownModelSettings',settings)
click('openHeartbeat',()=>{
  show('settings')
  document.querySelector('#settings .presence').scrollIntoView({block:'start'})
})
click('clear',()=>{
  if(busy)throw Error(t('请等待回复完成','Wait for the reply to finish.'))
  sheet(t('清空对话？','Clear chat?'))
  add(node('p',t('本机保存的对话将被删除。资产账户和模型设置会保留。','This deletes local chat history. Your account and model settings will be kept.')))
  action(t('确认清空','Clear chat'),()=>deleteHistory([]))
})
const short=s=>publicAddress(s).slice(0,12)+'…'+s.slice(-5)
const time=t=>new Date(t*1000).toLocaleString(locale(),{hour12:false})
const trim=x=>String(x).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')
const localWallets=()=>[...new Set([state.owner,...(state.wallets||[])].filter(Boolean))]
const rewardOwner=()=>state.pulse?.boundOwner || (state.pulse?.bound && !('boundOwner' in state.pulse)?state.owner:'')
function walletRow(pub,handler){
  const current=pub===state.owner && !state.watchOnly
  const button=node('button','','walletRow'+(current?' current':''))
  const labels=[]
  if(current)labels.push(t('当前钱包','Current'))
  if(pub===rewardOwner())labels.push(t('奖励账户','Rewards'))
  const name=node('span',short(pub))
  if(labels.length)name.append(node('small',labels.join(' · ')))
  button.setAttribute('aria-label',[publicAddress(pub),...labels].join(' '))
  button.append(name,node('span','›'))
  click(button,handler)
  add(button)
}
function changedWallet(pub,watchOnly){
  state.watchOnly=watchOnly
  state.address=pub
  if(!watchOnly){
    state.wallets=[...new Set([...localWallets(),pub])]
    state.owner=pub
    state.hasWallet=true
  }
  funds=null
  fundsError=''
  fundsSeq++
  $('pay').value=''
  resetQuote()
  close()
  if(page==='bancor')loadFunds()
  else if(page==='assets')refreshAssets()
}
async function pick(pub,watchOnly=true) {
  if(!watchOnly && !localWallets().includes(pub))throw Error(t('请先导入私钥','Import this wallet first.'))
  await request('watch',{pub,watchOnly})
  changedWallet(pub,watchOnly)
}
function accounts(){
  const trade=page==='bancor'
  sheet(trade?t('切换交易钱包','Switch trading wallet'):t('资产账户','Asset accounts'))
  if(state.owner){
    add(node('p',t('选择本机钱包。切换钱包不会改变设备的奖励账户。','Choose a local wallet. Switching wallets keeps your device’s reward account unchanged.'),'micro'))
    for(const pub of localWallets())walletRow(pub,()=>pub===state.owner && !state.watchOnly?close():pick(pub,false))
  }else action(t('创建本机账户','Create local account'),()=>create(false))
  action(t('导入私钥','Import private key'),()=>create(true),'soft')
  if(trade)return
  const watch=field(t('查看其他地址','View another address'),t('输入完整资产公钥','Enter the full asset public key'))
  action(t('仅查看余额与流水','View balance and activity only'),()=>pick(address(watch.value.trim())),'soft')
}
function create(recover,thenEnable=false,thenRelink=false) {
  sheet(recover?t('导入私钥','Import private key'):t('创建本机账户','Create local account'),recover)
  if(recover)add(node('p',t('下一步在手机安全窗口输入 K1 私钥。只在本机加密保存，不会将私钥发送给服务器。原钱包和奖励账户保留。','Enter the K1 private key in the next native window. It stays encrypted on this phone. Existing wallets and reward links are kept.')))
  else add(node('p',t('私钥加密保存在本机。请设置锁屏密码并备份私钥。卸载或清除数据会丢失未备份的私钥和设备身份。','Private keys are encrypted on this phone. Set a screen lock and back up your key. Uninstalling or clearing app data deletes your device identity and any keys you have not backed up.')))
  if(thenEnable)add(node('p',t('将生成模拟芯片并提交设备指纹和公钥，自动加入 NNI。每台设备限一个奖励身份，权重为真实芯片的 1/100。','A simulated chip will be created. Your device fingerprint and public key will be submitted to join NNI. Each device can have one reward identity. A simulated chip has 1/100 of a hardware chip’s reward weight.')))
  action(thenEnable?t('创建并开启奖励','Create and enable rewards'):recover?t('输入私钥','Enter private key'):t('确认创建','Create account'),async()=>{
    const owner=address(await request(recover?'walletImport':'walletCreate'))
    changedWallet(owner,false)
    if(thenEnable)await enable()
    else if(thenRelink)relink()
    else if(recover)notify(t('已切换到导入的钱包','Switched to imported wallet'))
  })
}
function relink(){
  const previous=rewardOwner()
  sheet(t('设备芯片换绑','Relink device chip'))
  if(state.watchOnly){
    add(node('p',t('当前地址仅供查看。请先切换到持有私钥的本机钱包。','This address is read-only. Switch to a local wallet first.')))
    action(t('切换钱包','Switch wallet'),accounts)
    return
  }
  if(!previous){
    add(node('p',t('尚未绑定设备，请先在奖励设置中开启奖励。','Enable rewards in Reward settings to link this phone first.')))
    return
  }
  add(node('p',t('原奖励账户','Current reward account'),'micro'),node('p',publicAddress(previous),'key'),
    node('p',t('选择新账户，核对两个公钥并验证手机解锁凭据。只有后续奖励会改到新账户，原余额不会转移。','Select a new account, review both keys and verify your screen lock. Only future rewards move to the new account. Existing balances stay in place.')))
  for(const target of localWallets().filter(pub=>pub!==previous)){
    walletRow(target,async()=>{
      if(relinking)return
      relinking=true
      const progress=node('p',t('正在核实换绑，请稍候…','Checking the new link…'),'micro')
      add(progress)
      try{
        const linked=await request('walletRebind',{previous,target})
        if(linked!==target)throw Error(t('换绑结果不匹配，请刷新重试','Unexpected relink result. Refresh and retry.'))
        state.pulse={active:state.pulse.active,bound:true,boundOwner:linked}
        if(progress.isConnected)close()
        paintPulse(state.pulse)
        await refreshPulse()
        notify(t('设备已换绑至 ','Reward account changed to ')+short(linked))
      }finally{
        progress.remove()
        relinking=false
      }
    })
  }
  action(t('导入新账户私钥','Import another key'),()=>create(true,false,true),'soft')
}
let relinking=false
click('rebind',relink)
click('tradeWallet',accounts)
click('accounts',accounts)
click('copy',async()=>{
  if(!state.address)return
  await request('copyPublicKey',{key:publicAddress(state.address)})
  if(page==='assets')notify(t('资产公钥已复制','Asset public key copied'))
})
let deviceKeys=null, deviceRead=0
function displayDevice(){
  $('copyDevice').hidden=$('deviceDetails').hidden=!deviceKeys
  $('deviceKey').textContent=deviceKeys?.[$('deviceFormat').value]||''
  $('deviceHint').textContent=deviceKeys?
    t('用于识别这台手机，不能用于收款。','Identifies this phone. Cannot receive funds.'):
    t('开启奖励后，可在这里查看公钥。','Enable rewards to see your device key here.')
}
async function loadDeviceKey(){
  const rev=++deviceRead
  try{
    const raw=await request('deviceKey')
    if(rev!==deviceRead)return
    deviceKeys=raw?deviceFormats(raw):null
    displayDevice()
  }catch{
    if(rev!==deviceRead)return
    deviceKeys=null
    displayDevice()
    $('deviceHint').textContent=t('暂时无法读取设备公钥，请刷新。','Could not read the device key. Tap Refresh to retry.')
  }
}
$('deviceFormat').onchange=displayDevice
click('copyDevice',async()=>{
  const key=deviceKeys?.[$('deviceFormat').value]
  if(!key)return
  await request('copyPublicKey',{key})
  if(page==='assets')notify(t('设备公钥已复制','Device public key copied'))
})
click('manage',()=>{
  if(!state.owner || state.watchOnly)return accounts()
  sheet(t('账户与备份','Account & backup'))
  add(node('p',publicAddress(state.owner),'key'),node('p',t('请在安全环境中手抄备份，任何人取得私钥后都能使用你的资产。请勿把私钥发给他人或模型。','Write your private key down in a safe place. Anyone with it can spend your funds. Never send it to another person or a model.')))
  action(t('验证身份并查看私钥','Verify identity to view private key'),async()=>{
    await request('walletBackup',{owner:state.owner})
    close()
  })
  action(t('导入私钥','Import private key'),()=>create(true),'soft')
  if(rewardOwner())action(t('设备芯片换绑','Relink device chip'),relink,'soft')
})
let seq=0, lastRead=0, reading=false
function refreshVisible() {
  if(!state || dialog.open || document.hidden) return
  if(page==='settings')refreshMediaLog()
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
  $('address').textContent=pub?(!state.watchOnly && pub===state.owner?t('本机 · ','Local · '):t('只读 · ','View · '))+short(pub):t('还没有资产账户','No asset account yet')
  $('copy').hidden=!pub
  $('manage').textContent=state.owner?t('账户与备份','Account & backup'):t('创建或导入账户','Add account')
  $('transfer').disabled=!pub || state.watchOnly || state.owner!==pub
  if(!silent){
    $('history').replaceChildren()
    $('aic').textContent=$('usd').textContent='—'
    $('balanceStatus').textContent=pub?t('查询中…','Loading…'):t('创建本机账户，或输入公钥查看资产。','Create a local account or enter a public key to view assets.')
  }
  if(!pub)return
  try{
    const b=await request('balance',{pub})
    if(rev!==seq)return
    $('aic').textContent=trim(b.account.aic_balance)
    $('usd').textContent=trim(b.account.usd_balance)
    $('balanceStatus').textContent=t('已更新 · ','Updated · ')+new Date().toLocaleTimeString(locale())
    $('history').replaceChildren()
    const list=b.activity.transactions
    if(!list.length)$('history').append(node('p',t('还没有资产流水','No activity yet')))
    for(const entry of list) {
      const title=({heartbeat_reward_credit:t('奖励','Reward'),asset_transfer:t('转账','Transfer'),bancor_buy:t('买入','Buy'),bancor_sell:t('卖出','Sell')})[entry.transaction_kind]||t('账户变动','Account activity')
      const rows=entry.flows.filter(x=>x.from?.address===pub||x.to?.address===pub)
      const item=node('div','','line')
      const detail=node('div',title)
      if(entry.created_at_unix)detail.append(node('div',time(entry.created_at_unix),'micro'))
      if(entry.memo)detail.append(node('small',entry.memo))
      item.append(detail,node('b',rows.map(x=>(x.to?.address===pub?'+':'−')+trim(x.amount)+' '+x.asset).join(' / ')))
      $('history').append(item)
    }
  }catch(e){if(rev===seq)$('balanceStatus').textContent=(silent?t('刷新失败，显示上次余额。','Refresh failed. Showing the previous balance. '):'')+e.message}
  finally{if(rev===seq)reading=false}
}
click('alerts',()=>Host.alerts())
function paintPulse(d) {
  $('alerts').hidden=!d.active||!Host.needsAlerts()
  state.pulse=d
  $('bindingRow').hidden=!rewardOwner()
  $('boundAccount').textContent=rewardOwner()?short(rewardOwner()):''
  const phase=pulsePhase(d)
  $('board').dataset.phase=phase
  $('online').textContent=phase==='idle'?t('已停止','Stopped'):phase==='active'?t('运行中','Running'):
    d.confirmed===false?t('重试中','Retrying'):d.time && d.eligible===false?t('暂未计奖','Not eligible'):t('等待确认','Pending')
  $('pulseStatus').textContent=d.active?(d.message||t('正在发送首次心跳','Sending the first heartbeat…')):t('首次安装默认关闭。开启后会在后台定期发送心跳，模拟芯片的奖励权重为真实芯片的 1/100。','Off on first install. Once enabled, heartbeats run periodically in the background. A simulated chip has 1/100 of a hardware chip’s reward weight.')
  if(phase==='pending' && d.time && d.confirmed!==false && d.eligible){
    $('pulseStatus').textContent=t('正在等待新的心跳确认…','Waiting for a new heartbeat confirmation…')
  }
  $('last').textContent=d.time?t('最近确认 ','Last confirmed ')+time(d.time)+t(' · 累计 ',' · Total ')+d.count+t(' 次',''):''
  $('serviceState').textContent=d.active?t('运行中','Running'):t('已停止','Stopped')
  $('serviceState').classList.toggle('stopped',!d.active)
  $('serviceNote').textContent=d.active && d.time
    ? t('上次确认 · ','Last confirmed · ')+time(d.time)+(d.confirmedNode?' · '+d.confirmedNode.replace(/^https:\/\//,''):'')
    : $('pulseStatus').textContent
  if(d.active && d.confirmed===false)$('serviceNote').textContent=$('pulseStatus').textContent
  $('toggle').classList.toggle('soft',d.active)
  $('toggle').textContent=d.active?t('关闭奖励','Disable rewards'):t('开启奖励','Enable rewards')
}
async function enable() {
  $('toggle').disabled=true
  $('serviceNote').textContent=$('pulseStatus').textContent=t('正在验证手机身份…','Verifying this phone…')
  try {
    if(!state.pulse.bound)await request('bind')
    await request('start')
    await refreshPulse()
    if(page==='assets')await balance()
  } catch(e){$('serviceNote').textContent=$('pulseStatus').textContent=e.message;throw e} finally {$('toggle').disabled=false;loadDeviceKey()}
}
click('toggle',async()=>{
  if(state.pulse.active){await request('stop');await refreshPulse();notify(t('正在停止心跳','Stopping heartbeat…'));return}
  if(!state.owner)return create(false,true)
  if(!state.pulse.bound && state.watchOnly)throw Error(t('请先在资产页切换到本机钱包','Switch to a local wallet in Assets first.'))
  if(state.pulse.bound)return enable()
  sheet(t('开启奖励','Enable rewards'))
  add(node('p',t('将本机模拟芯片与 ','Link this simulated chip to ')+short(state.owner)+t(' 绑定，自动申请加入白名单。每台设备只允许一个奖励身份。',' and request automatic enrollment. Only one reward identity is allowed per device.')))
  action(t('绑定并开启','Link and start'),async()=>{close();await enable()})
})
function refreshAssets(){loadDeviceKey();return balance()}
click('refresh',refreshAssets)
function requireOwner(){
  if(!state.owner)throw Error(t('请先在资产页创建或导入本机账户','Create or import a local account in Assets first.'))
  if(state.watchOnly || state.address!==state.owner)throw Error(t('当前是只读地址，请先切换到本机账户','This is a read-only address. Switch to the local account first.'))
  return state.owner
}
function confirm(c,d,listing){
  const p=checkIntent(c,d), trade=d.type==='trade'
  sheet(trade?t('确认兑换','Confirm trade'):t('确认转账','Confirm transfer'))
  add(node('small',t('资产账户','Asset account')),node('p',publicAddress(d.pub),'key'))
  if(trade){
    const [input,output]=d.side==='buy'?['USD','AIC']:['AIC','USD']
    add(stat(t('支付','Pay'),amount(p.input_units)+' '+input),stat(t('手续费（已含）','Fee included'),amount(p.quoted_fee_units)+' '+input),
        stat(t('预计收到','Estimated output'),amount(p.quoted_output_units)+' '+output),stat(t('最少收到','Minimum received'),amount(p.min_output_units)+' '+output))
  }else{
    add(node('small',t('收款地址','Recipient')),node('p',publicAddress(d.to),'key'),stat(t('转账金额','Amount'),amount(p.amount_units)+' '+p.asset),node('p',t('备注 ','Memo · ')+(p.memo||t('无','None'))))
  }
  if(listing?.side==='sell')add(node('small',t('转账成功后将申请下架这条卖单。','This sell post will be removed after transfer.')))
  const marker=$('error')
  add(node('p',t('有效至 ','Expires ')+time(p.expires_at_unix)+t('。完成后无法撤销。','. This action cannot be undone.'),'micro'))
  action(t('验证并确认','Verify and confirm'),async()=>{
    if(listing)assertLive(listing)
    const removal=listing?.side==='sell'?listingPayload('withdraw',listing):''
    const auth=await request('walletAuthorize',{payload:c.signing_payload,removal})
    if(!dialog.open || !marker.isConnected || requireOwner()!==d.pub)throw Error(t('确认已失效','Confirmation expired.'))
    if(listing)assertLive(listing)
    checkIntent(c,d)
    const payload={task_id:p.task_id,signature:auth.signature,...(trade?{quote_id:p.quote_id}:{transfer_id:p.transfer_id})}
    const remove=removal?{payload:removal,signature:auth.removalSignature}:null
    close()
    notify(t('正在提交，请勿重复操作','Submitting. Do not submit again.'))
    try{
      const r=await request(trade?'confirmTrade':'confirmTransfer',payload)
      if(trade?(r.status!=='bancor_trade_completed'||r.trade.quote_id!==p.quote_id):
          (r.status!=='asset_transfer_completed'||r.transfer.transfer_id!==p.transfer_id)) throw Error(t('回执不匹配','Receipt mismatch'))
      show('assets')
      if(remove){
        try{
          const result=await request('c2cWithdraw',remove)
          if(result.status!=='withdrawn' || result.id!==listing.id)throw Error()
          notify(t('转账完成，卖单已下架','Transfer complete. Listing removed.'))
        }catch{notify(t('转账已完成，请到我的发布检查下架状态，不要重复转账。','Transfer complete. Check My posts. Do not send again.'))}
        return
      }
      notify(trade?t('兑换已完成','Trade completed'):t('转账已完成','Transfer completed'))
    }catch(e){notify(e.message+t('。请先核对资产流水，避免重复提交。',' Check your activity before trying again.'))}
  })
}
click('transfer',()=>{
  const pub=requireOwner()
  sheet(t('发起转账','Send funds'))
  const to=field(t('收款地址','Recipient'),t('收款方资产公钥','Recipient’s asset public key'))
  const asset=node('select','')
  for(const s of ['AIC','USD'])asset.append(node('option',s))
  asset.id='transferAsset'
  const label=node('label',t('转出资产','Asset to send'))
  label.htmlFor=asset.id
  add(label,asset)
  enhanceChoice(asset)
  const input=field(t('金额','Amount'),'0.00');input.inputMode='decimal'
  const memo=field(t('备注（选填）','Memo (optional)'),t('将出现在公开流水中','Visible in public activity'))
  action(t('核对转账','Review transfer'),async()=>{
    const d={type:'transfer',pub,to:address(to.value.trim()),asset:asset.value,value:input.value,memo:memo.value.trim()}
    if(d.pub===d.to)throw Error(t('收款地址与当前账户相同','The recipient is your current account.'))
    if(new TextEncoder().encode(d.memo).length>256)throw Error(t('备注过长','Memo is too long.'))
    await reviewTransfer(d,input)
  })
})
async function reviewTransfer(d,marker,listing){
  const c=await request('transfer',{request_id:requestId(),authorization_mode:'asset_owner',
    from_asset_owner_pubkey:d.pub,to_asset_owner_pubkey:d.to,asset:d.asset,amount:amount(units(d.value)),
    signing_payload_schema_version:2,memo:d.memo})
  if(marker.isConnected && (!listing || marker.checked))confirm(c,d,listing)
}
const c2c=setupC2C({placeData,regionLabels,$,request,node,click,notify,sheet,add,action,stat,field,close,requireOwner,time,show,reviewTransfer,
  localAccount:()=>state.hasWallet && !state.watchOnly && state.owner===state.address?state.owner:null})
let funds=null, fundsError='', fundsSeq=0, lastFundsRead=0, previewBusy=false, draftVersion=0
function renderFunds(){
  const pub=state.address, owner=state.watchOnly?null:state.owner
  const info=paymentState({pub,owner,funds,side,value:$('pay').value,error:fundsError})
  $('tradeAccount').textContent=pub?(pub===owner?'':t('只读 · ','View · '))+short(pub):t('尚未选择','No wallet selected')
  $('tradeWallet').disabled=previewBusy
  $('fundsLabel').textContent=pub && pub!==owner?t('查看余额','Read-only balance'):side==='sell'?t('可卖出','Available to sell'):t('可用余额','Available')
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
    fundsError=e.message||t('余额查询失败','Balance unavailable')
  }
  return renderFunds()
}
function refreshBancor(){
  loadFunds()
  return Promise.all([market(),candleChart.load()])
}
$('maxPay').onclick=()=>{
  const max=renderFunds().max
  if(!max || previewBusy)return
  $('pay').value=max
  resetQuote()
}
function resetQuote(){
  draftVersion++
  quote=null;$('quote').replaceChildren();paintQuote()
  renderFunds()
}
function choose(s) {
  if(side===s)return
  side=s
  for(const name of ['buy','sell'])$(name).classList.toggle('on',name===s)
  $('payLabel').textContent=t('支付 ','Pay ')+(s==='buy'?'USD':'AIC')
  $('pay').value=''
  resetQuote()
  if(Date.now()-lastFundsRead>4000 || fundsError)loadFunds()
}
$('pay').oninput=resetQuote
for(const name of ['buy','sell'])click(name,()=>choose(name))
let lastMarket=null, marketSeq=0, marketLoading=false
const candleChart=setupCandleChart({$,request,paintMarket})
$('poolGuide').ontoggle=()=>{
  const guide=$('poolGuide')
  if(guide.open)guide.scrollIntoView({block:guide.offsetHeight>$('tradeScroll').clientHeight?'start':'nearest'})
}
function paintMarket(){
  $('payLabel').textContent=t('支付 ','Pay ')+(side==='buy'?'USD':'AIC')
  const p=lastMarket
  const reserves=marketReserves(p)
  $('reserveAic').textContent=marketLoading?'—':reserves.aic
  $('reserveUsd').textContent=marketLoading?'—':reserves.usd
  $('fundingUsd').textContent=marketLoading?'—':reserves.funding
  $('poolRule').textContent=marketLoading?t('正在读取规则…','Loading rule…'):poolRule(p)
  const price=candleChart.price(p)
  $('price').textContent=price!=null?trim(price):'—'
  const change=p?.daily_marginal_price?.change_percent
  $('trend').textContent=change!=null?t('今日 ','Today ')+(Number(change)>0?'+':'')+change+'% · UTC':'—'
  $('trend').className='badge '+(change>0?'gain':change<0?'loss':'flat')
  $('tradeHint').textContent=p?t('手续费 ','Fee ')+(p.fee_bps/100)+t('%  ·  滑点保护 0.5%','%  ·  Slippage limit 0.5%'):''
}
async function market(){
  const seq=++marketSeq
  resetQuote()
  lastMarket=null
  marketLoading=true
  paintMarket()
  try{
    const p=await request('market')
    if(seq!==marketSeq || page!=='bancor')return
    lastMarket=p
  }catch(e){
    if(seq!==marketSeq || page!=='bancor')return
    throw e
  }finally{
    if(seq===marketSeq && page==='bancor'){
      marketLoading=false
      paintMarket()
    }
  }
}
$('preview').onclick=async()=>{
  if(previewBusy)return
  previewBusy=true
  renderFunds()
  try {await previewTrade()}catch(e){error(e)}
  finally{previewBusy=false;renderFunds()}
}
function paintQuote(){
  if(!quote){
    $('preview').textContent=t('查看报价','Get quote')
    return
  }
  const q=quote,buy=side==='buy'
  const out=buy?' AIC':' USD'
  $('quote').replaceChildren(stat(t('预计收到','Estimated output'),amount(q.output_units)+out),stat(t('手续费','Fee'),amount(q.fee_units)+(buy?' USD':' AIC')),
    stat(t('最少收到','Minimum received'),amount(q.min_output_units)+out),stat(t('价格影响','Price impact'),(q.price_impact_bps/100)+'%'))
  $('preview').textContent=t('核对兑换','Review trade')
}
async function previewTrade(){
  const version=draftVersion
  const input=amount(units($('pay').value))
  const body={side,input_amount:input,slippage_bps:50}
  if(!quote){
    const q=await request('quote',body)
    if(version!==draftVersion || page!=='bancor')return
    if(q.side!==side || q.input_units!==units(input) || BigInt(q.min_output_units)<=0n)throw Error(t('报价异常，请刷新','Invalid quote. Refresh and try again.'))
    quote=q
    paintQuote()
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
let usage=null, relayBusy=false, quotaError=''
function quotaHelp(){
  return t('使用本机公钥自动获取并启用对话额度，无需 API Key。管理员可查看设备公钥和用量。','Use this device’s public key to activate chat without an API key. Admins can see the public key and usage.')
}
function modelLabel(){
  return state.settings.relay?t('本机额度','Device allowance'):t('自定义服务','Custom service')
}
function paintQuota(){
  const active=state.settings.relay
  if(active&&exhausted)hideSuggestions()
  $('allowance').hidden=state.nodes.lab
  $('quotaEnable').hidden=!!active
  $('quotaEnable').disabled=relayBusy
  $('quotaRefresh').hidden=!active
  $('quotaRefresh').disabled=relayBusy
  $('quotaNumbers').hidden=!active || !usage
  $('quotaCount').textContent=active && usage?usage.remaining+' / '+usage.daily+t(' 次',' calls'):''
  $('ownModelSettings').hidden=$('emptyQuota').hidden=!(active && exhausted)
  $('quotaHint').textContent=quotaError || (active&&exhausted?t('今日额度已耗尽，建议配置自己的模型，或等待额度重置。','Today’s allowance is used up. Set up your own model or wait for the reset.'):relayBusy?
    (active?t('正在查询额度…','Checking allowance…'):t('正在验证本机身份…','Verifying this phone…')):
    !active?quotaHelp():
    usage?t('下次重置 ','Resets ')+time(usage.reset):t('点击刷新查看剩余额度','Tap Refresh to check your allowance.'))
}
async function loadQuota(enable){
  if(relayBusy || state.nodes.lab || (!enable && !state.settings.relay))return
  if(enable && busy)throw Error(t('请等待回复完成','Wait for the reply to finish.'))
  relayBusy=true
  quotaError=''
  paintQuota()
  try{
    if(enable){
      const result=await request('relayEnable')
      usage=result.usage
      state.settings=result.settings
      drawChat()
      paintNodes()
      if(usage.remaining>0)notify(t('LLM 已配置，可以开始对话','LLM ready. You can start chatting.'))
    }else usage=await request('relayQuota')
    exhausted=usage.remaining===0
  }catch(e){
    usage=null
    quotaError=e.message
  }finally{
    relayBusy=false
    paintQuota()
  }
}
click('quotaEnable',()=>loadQuota(true))
click('quotaRefresh',()=>loadQuota(false))
let pulseRead=0, nodeBusy=false, checkRevision=0
async function refreshPulse(){
  const rev=++pulseRead
  const d=await request('pulse')
  if(rev===pulseRead)paintPulse(d)
}
function nodeResult(text='',failed=false){
  $('nodeResult').textContent=text
  $('nodeResult').hidden=!text
  $('nodeResult').classList.toggle('failed',failed)
}
function paintNodes(){
  const {selected,presets,custom,lab}=state.nodes
  paintQuota()
  $('modelName').textContent=state.settings.ready?modelLabel():t('未配置','Not configured')
  $('checkNode').hidden=$('customNode').hidden=lab
  $('removeNode').hidden=!custom
  $('customNode').textContent=custom?t('编辑自定义节点','Edit custom node'):t('＋ 自定义节点','＋ Custom node')
  $('nodeList').replaceChildren()
  for(const [i,url] of (custom?[...presets,custom]:presets).entries()){
    const label=lab?'USB':url===custom?t('自定义节点','Custom node'):t('节点 ','Node ')+(i+1)
    const option=node('button','','nodeChoice')
    const title=node('span',label)
    title.append(node('small',url.replace(/^https:\/\//,'')))
    option.append(title)
    option.setAttribute('aria-pressed',String(url===selected))
    click(option,async()=>{
      if(url===selected || nodeBusy)return
      await changeNode('use',url)
    })
    $('nodeList').append(option)
  }
}
async function changeNode(action,url){
  if(nodeBusy)return
  nodeBusy=true
  ++checkRevision
  nodeResult()
  const currentForm=$('error')
  try {
    state.nodes=await request('heartbeatNode',{action,url})
    if(currentForm && currentForm===$('error'))close()
    paintNodes()
    nodeResult(action==='remove'?t('已移除自定义节点','Custom node removed'):
      t('已选择 ','Selected ')+state.nodes.selected.replace(/^https:\/\//,''))
  }finally{nodeBusy=false}
}
click('checkNode',async()=>{
  if(nodeBusy)return
  const rev=++checkRevision
  nodeResult(t('正在检测当前节点…','Checking the selected node…'))
  try{
    const ms=await request('checkNode')
    if(rev===checkRevision)nodeResult(t('当前节点连接正常 · ','Selected node connected · ')+ms+' ms')
  }catch(e){
    if(rev===checkRevision)nodeResult(e.message,true)
  }
})
click('customNode',()=>{
  if(nodeBusy)return
  sheet(t('自定义心跳节点','Custom heartbeat node'))
  add(node('p',t('请只使用你信任的节点。心跳会发送设备公钥和指纹。账户绑定和交易仍使用内置节点。','Use a node you trust. Heartbeats share your device public key and fingerprint. Account linking and trades stay on built-in nodes.')))
  const url=field(t('节点地址','Node URL'),'https://node.example.com',state.nodes.custom||'','url')
  action(t('检测并使用','Check and use'),async()=>{
    const button=$('form').querySelector('button')
    button.textContent=t('正在检测…','Checking…')
    try{await changeNode('custom',url.value.trim())}
    finally{button.textContent=t('检测并使用','Check and use')}
  })
})
click('removeNode',()=>{
  if(nodeBusy)return
  sheet(t('移除自定义节点？','Remove custom node?'))
  add(node('p',state.nodes.custom))
  if(state.nodes.custom===state.nodes.selected)add(node('p',t('将切回节点 1，心跳开关保持不变。','Node 1 will be selected. The heartbeat on/off setting will stay the same.')))
  action(t('确认移除','Remove node'),()=>changeNode('remove'))
})
function paintHeader(next){
  $('top').hidden=next==='settings'
  if(next==='c2c'){
    $('title').textContent=$('c2cTitle').textContent
    $('top').textContent=t('返回资产','Assets')
    return
  }
  if(next==='settings'){
    $('title').textContent=t('设置','Settings')
    return
  }
  $('title').textContent=next==='chat'?state.name:next==='assets'?t('NNI 资产','NNI assets'):'Bancor'
  $('top').textContent=next==='chat'?t('模型设置','Model'):next==='assets'?t('刷新余额','Refresh'):t('刷新','Refresh')
}
function show(next) {
  dismissChoice()
  if(next!==page)$('notice').hidden=true
  if(page==='c2c' && next!=='c2c')c2c.leave()
  if(page==='bancor' && next!=='bancor')candleChart.leave()
  $('c2c').hidden=next!=='c2c'
  page=next
  fundsSeq++
  draftVersion++
  clearInterval(tick)
  for(const btn of document.querySelectorAll('nav button')){
    const selected=next===btn.dataset.tab
    $(btn.dataset.tab).hidden=!selected
    const active=selected || (next==='c2c' && btn.dataset.tab==='assets')
    btn.classList.toggle('on',active)
    if(active)btn.setAttribute('aria-current','page')
    else btn.removeAttribute('aria-current')
  }
  paintHeader(next)
  if(next==='c2c'){
    click('top',()=>show('assets'))
    c2c.enter().catch(error)
  }else if(next!=='settings')click('top',next==='chat'?settings:next==='assets'?refreshAssets:refreshBancor)
  hideSuggestions()
  if(next==='chat')drawChat()
  if(next==='bancor'){
    funds=null
    refreshBancor().catch(error)
    tick=setInterval(()=>{if(Date.now()-lastFundsRead>=60000)refreshVisible()},5000)
  }
  if(next==='settings'){
    paintNodes()
    refreshMediaLog()
    loadQuota(false)
    nodeResult()
  }
  if(next==='assets')refreshAssets()
  if(next==='assets' || next==='settings'){
    paintPulse(state.pulse)
    refreshPulse().catch(error)
    tick=setInterval(()=>{
      if(document.hidden)return
      refreshPulse().catch(error)
      if(page==='assets' && Date.now()-lastRead>=60000)refreshVisible()
    },3500)
  }
}
let mediaRead=0, adminTask=null, queueState='waiting'
function mediaProblem(status){
  return ({
    unbound:t('请先在奖励设置中绑定本机账户。','Bind this phone to an account in Reward settings first.'),
    unsupported:t('当前设备架构不支持接单。','This device architecture is unsupported.'),
    node:t('请在奖励设置中选择内置节点。','Select a built-in node in Reward settings.'),
    retry:t('暂时无法连接任务服务，正在重试。','Cannot reach the task service. Retrying.'),
    rejected:t('任务验证失败。请检查系统时间和应用版本。','Verification failed. Check the phone clock and app version.'),
    paused:t('请保持应用在前台并解锁手机。','Keep the phone unlocked with this app open.')
  })[status]||''
}
function paintAdminTask(){
  const enabled=!!state.edgeMedia
  const problem=enabled?mediaProblem(queueState):''
  const label=!enabled?t('已关闭','Off'):adminTask?t('下载中','Saving'):
    queueState==='reporting'?t('回报中','Reporting'):''
  $('directReceive').setAttribute('aria-checked',String(enabled))
  $('mediaState').hidden=!label
  $('mediaState').textContent=label
  $('mediaDetail').textContent=problem
  $('mediaDetail').hidden=!problem
  $('mediaBadge').hidden=!enabled||!label
  $('mediaBadge').textContent=enabled?label:''
  $('adminProgress').hidden=!enabled||!adminTask
  if(!enabled||!adminTask)return
  const {site,index,total}=adminTask
  const progress=total?t('下载 ','Saving ')+index+' / '+total:t('解析中','Reading post')
  $('adminStatus').textContent=site+' · '+progress
}
window.mediaQueueState=status=>{
  if(status==='off'){state.edgeMedia=false;adminTask=null}
  queueState=status
  paintAdminTask()
}
window.mediaProgress=(site,index,total)=>{
  if(!state.edgeMedia)return
  adminTask=site?{site,index,total}:null
  paintAdminTask()
  refreshMediaLog()
}
click('mediaBadge',()=>{
  show('settings')
  $('mediaLog').open=true
  $('receiver').scrollIntoView({block:'start'})
})
click('stopAdmin',()=>Host.stopAdminMedia())
async function refreshMediaLog(){
  if(page!=='settings' || !$('mediaLog').open)return
  const current=++mediaRead
  try{
    const rows=await request('mediaLog')
    if(current!==mediaRead)return
    const states={
      running:t('下载中','Saving'),saved:t('已保存','Saved'),failed:t('失败','Failed'),
      stopped:t('已停止','Stopped'),partial:t('部分保存','Partial'),interrupted:t('已中断','Interrupted'),
      tooLarge:t('超出大小限制','Size limit exceeded'),unavailable:t('没有公开原文件','No public file')
    }
    const entries=rows.map(row=>{
      const card=node('div','','mediaRecord')
      const heading=node('div','','line')
      heading.append(node('span',row.admin?t('管理员任务','Admin task'):t('本机对话','Local chat')),node('span',states[row.status],'badge'))
      card.append(heading,node('small',time(row.at)+' · '+row.site))
      if(row.received!=null){
        const size=row.received>=1000000?(row.received/1000000).toFixed(2)+' MB':Math.ceil(row.received/1000)+' KB'
        card.append(node('small',t('已保存 ','Saved ')+row.saved+t(' 个文件 · 接收 ',' files · Received ')+size))
      }
      return card
    })
    if(!entries.length)entries.push(node('p',t('暂无调用记录','No downloads yet.'),'micro'))
    $('mediaRecords').replaceChildren(...entries)
  }catch(e){error(e)}
}
$('mediaLog').ontoggle=refreshMediaLog
async function mediaAccess(allow){
  const result=await request('edgeMedia',{allow})
  if(result!==(allow?'on':'off'))throw Error(mediaProblem(result)||t('设置未保存，请重试。','Could not save. Try again.'))
  state.edgeMedia=allow
  if(!allow)adminTask=null
  queueState='waiting'
  paintAdminTask()
  if(dialog.open)close()
}
function mediaConsent(){
  sheet(t('自动接收媒体任务？','Accept media tasks automatically?'))
  add(node('p',t('开启后，管理员可多次向本机派发公开作品。应用在前台时会自动下载，不再逐次询问。每单最多 32 个文件、'+state.taskMB+' MB，可能消耗移动流量和存储空间。','An administrator can assign multiple public posts. Each downloads automatically while this app is open, using mobile data and storage. Each task is limited to 32 files and '+state.taskMB+' MB.')))
  add(node('p',t('来源网站可以看到本机出口 IP。文件只保存在本机，平台会收到执行状态、耗时、保存数量和接收字节数。','The source site sees your public IP. Files stay on this phone. The service receives status, duration, file count and bytes received.')))
  add(node('p',t('在「设置 → 管理员媒体任务」可查看记录、停止当前下载或关闭自动接收。离开应用即停止，重新打开后继续接收新任务。','In Settings → Admin media tasks, you can review activity, stop a download or turn off automatic downloads. Leaving stops the task. Reopening resumes the queue.'),'micro'))
  action(t('同意并开启','Allow and enable'),()=>mediaAccess(true))
  action(t('暂不开启','Leave off'),close,'soft')
}
click('directReceive',()=>{
  if(!state.edgeMedia)return mediaConsent()
  sheet(t('关闭会影响任务收益','Turning this off affects future earnings'))
  add(node('p',t('关闭会停止当前下载和后续接单。收益功能上线后，关闭期间无法获得对应任务收益。','This stops the download and future assignments. Once paid tasks launch, you cannot earn from them while access is off.')))
  add(node('p',t('媒体任务收益功能尚未上线。','Paid media tasks are not available yet.'),'micro'))
  action(t('确认关闭','Turn off'),()=>mediaAccess(false))
  action(t('保留开启','Keep enabled'),close,'soft')
})
const wakeGuide=document.querySelector('.wakeGuide')
wakeGuide.ontoggle=()=>{
  if(wakeGuide.open)wakeGuide.scrollIntoView({block:wakeGuide.offsetHeight>$('settings').clientHeight?'start':'nearest'})
}

// Read the device preference before loading account data. A mode change keeps the current view intact.
const appearanceButtons=document.querySelectorAll('.appearance button')
let appearance
window.refreshAppearance=()=>{
  appearance=JSON.parse(Host.appearance())
  const {palette,mode,dark}=appearance
  const root=document.documentElement
  root.dataset.palette=palette
  root.classList.toggle('simpleDisplay',!!appearance.simpleDisplay || !window.CSS || !CSS.supports('height','100dvh'))
  root.dataset.theme=dark?'dark':'light'
  for(const button of appearanceButtons){
    const selected=button.dataset.palette===palette || button.dataset.mode===mode
    button.setAttribute('aria-pressed',String(selected))
  }
}
for(const button of appearanceButtons)button.onclick=()=>{
  if(button.getAttribute('aria-pressed')==='true')return
  Host.setAppearance(button.dataset.palette || appearance.palette,button.dataset.mode || appearance.mode)
  window.refreshAppearance()
}
window.refreshAppearance()

// Capture only static labels, never chat, keys, model names, amounts or transaction memos.
const labels=Array.from(document.querySelectorAll('[data-en]'),el=>[el,el.textContent])
const aria=Array.from(document.querySelectorAll('[data-en-aria]'),el=>[el,el.getAttribute('aria-label')])
const updates=setupUpdates({$,click,request,sheet,action,add,node,close})
const refreshChecks=setupChecks({$,click,request,node,notify,time})
const refreshGuide=setupWakeGuide($)
function applyLanguage(){
  dismissChoice()
  setLanguage(state.language)
  hideSuggestions()
  $('suggestions').replaceChildren()
  updates.render()
  refreshGuide(state.phoneBrand,state.manufacturer)
  const info=state.verification
  $('verifyHelp').hidden=!info
  if(info){
    $('verifyModel').textContent=[state.phoneBrand,info.model,'Android '+info.android].filter(Boolean).join(' · ')
    const paths=[t('系统硬件证明','System hardware verification')]
    if(info.box)paths.push('StrongBox')
    if(info.mi)paths.push(t('小米可信设备','Xiaomi device checks'))
    if(info.hms)paths.push('HMS Safety Detect')
    $('verifyPaths').textContent=paths.join(' → ')
  }
  refreshChecks()
  document.documentElement.lang=locale()
  document.title=state.name
  for(const button of document.querySelectorAll('[data-language]')){
    const selected=button.dataset.language===state.languageMode
    button.classList.toggle('on',selected)
    button.setAttribute('aria-pressed',String(selected))
  }
  for(const [el,zh] of labels)el.textContent=t(zh,el.dataset.en)
  for(const [el,zh] of aria)el.setAttribute('aria-label',t(zh,el.dataset.enAria))
  $('input').placeholder=t('输入消息或粘贴媒体链接…',$('input').dataset.enPlaceholder)
  paintAdminTask()
  shareHint()
  $('notice').hidden=true
}
async function updateLanguage(mode,language){
  state.languageMode=mode
  state.language=language
  applyLanguage()
  paintHeader(page)
  if(page==='c2c')c2c.language()
  paintPulse(state.pulse)
  paintNodes()
  ++checkRevision
  nodeResult()
  drawChat()
  displayDevice()
  paintMarket()
  if(page==='bancor')candleChart.render()
  paintQuote()
  renderFunds()
  if(page==='assets')refreshAssets()
  await refreshPulse()
  refreshMediaLog()
}
window.refreshSystemLanguage=language=>{
  if(state?.languageMode==='system' && state.language!==language)updateLanguage('system',language).catch(error)
}
for(const button of document.querySelectorAll('[data-language]'))click(button,async()=>{
  const mode=button.dataset.language
  if(state.languageMode===mode)return
  await updateLanguage(mode,await request('language',{language:mode}))
})
async function init(){
  state=await request('init')
  $('adminDir').textContent=state.adminDir||''
  $('receiver').hidden=!state.adminDir
  for(const field of document.querySelectorAll('select'))enhanceChoice(field)
  createBoard($('board'))
  applyLanguage()
  history=JSON.parse(state.history||'[]')
  for(const b of document.querySelectorAll('nav button'))click(b,()=>show(b.dataset.tab))
  show(page)
  document.documentElement.dataset.ready=''
  Host.mediaReady()
  updates.start(state)
}
init().catch(e=>{
  if(document.documentElement.hasAttribute('data-ready'))return error(e)
  if(typeof Host.startupFailed==='function')Host.startupFailed()
  else {error(e);clearTimeout(timer)}
})
