import {t} from './i18n.mjs'
const names={
 "browse": [
  "网页浏览与截图",
  "Page and screenshot"
 ],
 "interact": [
  "模拟表单与跳转",
  "Test form and navigation"
 ],
 "network": [
  "网络连接质量",
  "Connection quality"
 ],
 "availability": [
  "服务可用性",
  "Availability"
 ],
 "cdn": [
  "CDN 下载测速",
  "CDN throughput"
 ],
 "layout": [
  "页面兼容性",
  "Layout compatibility"
 ],
 "playback": [
  "视频首帧与卡顿",
  "Video playback"
 ],
 "media": [
  "媒体下载测试",
  "Sample media download"
 ],
 "ai": [
  "本地 AI 自检",
  "On-device AI check"
 ]
}
const labels={
 width:['宽度','Width'],height:['高度','Height'],scroll:['滚动距离','Scroll'],overflow:['布局溢出','Overflow'],
 form:['表单与跳转','Form navigation'],attempts:['请求次数','Requests'],success_pct:['成功率','Success rate'],
 primary_ms:['节点 1','Node 1'],secondary_ms:['节点 2','Node 2'],mean_ms:['平均响应','Mean response'],
 headers_ms:['响应耗时','Headers'],load_ms:['下载耗时','Download'],bytes:['样本大小','Sample size'],
 kbps:['平均速度','Throughput'],tracks:['媒体轨道','Tracks'],first_frame_ms:['本机首帧','Local first frame'],
 stalls:['本机卡顿次数','Local stalls'],played_ms:['播放时间','Played'],ocr:['文字识别','OCR'],
 classifier:['图像分类','Classification'],speech:['语音引擎','Speech engine']
}
const status={
 ok:['完成','Complete'],check_failed:['检测未通过，请检查网络或设备支持。','Check failed. Check network or device support.'],
 rejected:['派单验证失败，已拒绝执行。','Verification failed. Check refused.'],
 stopped:['已停止','Stopped'],idle:['暂无派给本机的巡检。','No check is assigned to this device.'],
 node:['请切换到内置心跳节点。','Select a built-in heartbeat node.'],
 unbound:['请先在设置中绑定本机。','Bind this phone in Settings first.'],
 unreachable:['未能连接工作服务，请检查节点和本机授权。','Check the node and device authorization.'],
 busy:['已有巡检在运行。','A check is already running.'],
 unsupported:['此设备仅支持本机检测。','This device supports local checks only.'],
 reported:['上次检测结果已补交。','Previous results delivered.'],
 expired:['上次任务已失效，结果未提交。可以领取新任务。','The previous check expired before delivery. You can claim a new one.']
}
const localName=name=>t(...(names[name]||['等待派单','Waiting for assignment']))
function metrics(values){
 return Object.entries(values||{}).filter(([k])=>labels[k]).map(([k,v])=>{
   const unit=k.endsWith('_ms')?' ms':k==='success_pct'?'%':k==='bytes'?' B':k==='kbps'?' kbps':['width','height','scroll'].includes(k)?' px':''
   return t(...labels[k])+' '+v+unit
 }).join(' · ')
}
export function setupChecks({$,click,request,node,notify,time}){
 let active=false, last=null
 const area=$('checkOutput'), actions=[$('claimCheck')]
 function render(){
   if(!last)return
   area.hidden=false
   const title=(last.name?localName(last.name)+' · ':'')+t(...(status[last.status]||status.check_failed))
   area.replaceChildren(node('b',title))
   if(last.metrics)area.append(node('small',metrics(last.metrics)))
   if(last.preview){
     const img=node('img','')
     img.alt=t('内置测试页截图','Built-in page screenshot')
     img.src='data:image/png;base64,'+last.preview
     area.append(img)
   }
   if(last.pending)area.append(node('small',t('结果待回传，下次领取时将先补交。','Result pending. The next claim will retry delivery.')))
   if(last.expired)area.append(node('small',t(...status.expired)))
 }
 async function history(){
   if(!$('checkHistory').open)return
   const rows=await request('checkHistory')
   const cards=rows.map(r=>{
     const card=node('div','','mediaRecord')
     card.append(node('b',localName(r.name)+' · '+t(...(status[r.status]||status.check_failed))))
     card.append(node('small',time(r.at)+' · '+(r.remote?t('管理员','Admin'):t('本机','Local'))+' · '+r.elapsed+' ms'))
     card.append(node('small',metrics(r.metrics)))
     return card
   })
   $('checkRows').replaceChildren(...(cards.length?cards:[node('p',t('暂无记录','No recent checks'),'micro')]))
 }
 window.checkProgress=name=>{
   if(active)area.textContent=localName(name)+'…'
 }
 async function run(name){
   if(active)return
   active=true
   actions.forEach(b=>b.disabled=true)
   last=null
   area.hidden=$('stopCheck').hidden=false
   window.checkProgress(name)
   $('stopCheck').scrollIntoView({block:'nearest'})
   try{last=await request('check',{name});render();await history()}
   finally{active=false;actions.forEach(b=>b.disabled=false);$('stopCheck').hidden=true}
 }
 for(const name in names){
   const button=node('button','','soft')
   button.id='test-'+name
   actions.push(button)
   click(button,()=>run(name))
   $('checkList').append(button)
 }
 click('claimCheck',()=>run('claim'))
 click('stopCheck',()=>{Host.stopCheck();area.textContent=t('正在停止…','Stopping…')})
 click('checkKey',async()=>{
   const key=await request('deviceKey')
   if(!key)return notify(t(...status.unbound))
   await request('copyPublicKey',{key});notify(t('已复制设备公钥','Device public key copied'))
 })
 $('checkHistory').ontoggle=()=>history().catch(e=>notify(e.message))
 const ai=$('aiText')
 const controls=Array.from($('localAI').querySelectorAll('.checkGrid button'))
 const clear=()=>{ai.hidden=$('clearAI').hidden=true;ai.textContent=''}
 click('clearAI',clear)
 for(const button of controls)click(button,async()=>{
   controls.forEach(b=>b.disabled=true)
   clear()
   ai.hidden=false
   ai.textContent=t('正在处理，请稍候…','Processing…')
   try{
     const result=await request(button.id)
     if(result.status==='cancelled'){clear();return}
     ai.textContent=result.status==='ok'?result.text:result.status==='empty'?t('未识别出内容。','Nothing recognized.'):
       t('请检查文件格式和大小，或换一个文件重试。','Check the file format and size or try another file.')
     $('clearAI').hidden=false
   }finally{controls.forEach(b=>b.disabled=false)}
 })
 return ()=>{
   for(const name in names)$('test-'+name).textContent=localName(name)
   render()
   history().catch(e=>notify(e.message))
 }
}
