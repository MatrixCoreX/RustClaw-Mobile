import {t} from './i18n.mjs'

export function setupUpdates({$,click,request,sheet,action,add,node,close}){
  const options=['autoCheck','autoDownload','wifiOnly']
  let result={}, busy=false, enabled=false, timer, installError=false
  function render(){
    const {latest,failed,available,remind,website,phase,size,done,needsPermission}=result
    const pending=phase==='downloading'||phase==='verifying'
    const ready=phase==='ready'
    const retry=phase==='failed'||phase==='space'
    const percent=Math.floor(100*(done || 0)/(size || 1))+'%'
    const sizeHint=size?' · '+Math.ceil(size/1048576)+' MB':''
    const message=installError ? t('安装未开始。请重试，或从官网下载。','Could not open installer. Retry or use the website.')
      : ready ? (needsPermission?t('已校验。允许此来源安装后，请返回再点「立即安装」。','Verified. Allow installs from this source, return and tap Install now again.'):t('已校验，可以安装。','Verified and ready to install.'))
      : phase==='waiting'?t('等待 Wi-Fi，可手动下载。','Waiting for Wi-Fi. You can download manually.')
      : phase==='downloading'?t('正在下载 ','Downloading ')+percent
      : phase==='verifying'?t('正在校验安装包…','Verifying update…')
      : phase==='space'?t('存储空间不足，清理后重试。','Free up storage and retry.')
      : retry?t('下载或校验失败，请重试。','Download or verification failed. Retry.')
      : ''
    $('updateStatus').textContent=available ? latest+sizeHint+' '+message
      : busy ? t('正在检查更新…','Checking for updates…')
      : failed ? t('暂时无法检查，请重试或查看发布页。','Check failed. Retry or visit the releases page.')
      : latest ? (latest===$('installedVersion').textContent ? t('已是最新版本','You’re up to date')
        : t('暂无更新，公开版本为 ','No update available. Public release · ')+latest)
      : ''
    $('checkUpdate').disabled=busy
    $('releasePage').hidden=!(available || failed)
    $('websitePage').hidden=!!(website && available)
    $('releasePage').textContent=website && available?t('从官网更新','Update from website'):t('查看发布页','View releases')
    $('updateBanner').hidden=!available || !remind
    $('updateTitle').textContent=available?(pending?message:ready?t('可安装 ','Ready · ')+latest:t('发现新版本 ','Update available · ')+latest):''
    $('updateBar').hidden=!pending
    $('updateBar').max=size||1
    if(phase==='verifying')$('updateBar').removeAttribute('value')
    else $('updateBar').value=done||0
    for(const id of ['updateAction','updateOpen']){
      $(id).hidden=!available || pending
      $(id).textContent=ready?t('立即安装','Install now'):retry?t('重新下载','Retry'):t('下载更新','Download')
      $(id).disabled=busy
    }
    for(const key of options){
      $(key).setAttribute('aria-checked',String(result[key]!==false))
      $(key).disabled=busy || (key==='wifiOnly' && result.autoDownload===false)
    }
  }
  async function run(op,input={}){
    if(!enabled || busy)return
    clearTimeout(timer)
    busy=true
    if(op!=='updateStatus')render()
    try{
      if(op==='installUpdate'){
        const {status}=await request(op,input)
        installError=status==='failed'
      }else{
        installError=false
        result=await request(op,input)
        if(result.confirmData){
          const version=result.latest
          sheet(t('使用流量下载？','Use mobile data?'))
          add(node('p',t('当前没有免费 Wi-Fi，下载可能消耗手机流量。','No unmetered Wi-Fi. Mobile charges may apply.')+' '+Math.ceil(result.size/1048576)+' MB'))
          action(t('继续下载','Continue'),()=>{close();return run('downloadUpdate',{version,allowData:true})})
          action(t('取消','Cancel'),close,'soft')
        }
      }
    }catch{result={...result,failed:true}}
    finally{
      busy=false
      render()
      const active=['downloading','verifying'].includes(result.phase)
      timer=setTimeout(()=>run(active||result.phase==='waiting'?'updateStatus':'checkUpdate',{manual:false}),
        active?800:result.phase==='waiting'?15000:3600000)
    }
  }
  click('websitePage',()=>Host.openWebsite())
  click('releasePage',()=>Host.openRelease())
  $('checkUpdate').onclick=()=>run('checkUpdate',{manual:true})
  for(const key of options)$(key).onclick=()=>run('updateSetting',{key,enabled:result[key]===false})
  click('updateLater',async()=>{
    const version=result.latest
    await request('updateLater',{version})
    result.remind=false
    render()
  })
  for(const id of ['updateAction','updateOpen'])$(id).onclick=()=>run(result.phase==='ready'?'installUpdate':'downloadUpdate',{version:result.latest})
  return {
    start(state){
      enabled=!!state.version && !state.nodes.lab
      if(!enabled)return
      $('updates').hidden=false
      $('installedVersion').textContent=state.version
      window.resumeUpdates=()=>run('checkUpdate',{manual:false})
      window.resumeUpdates()
    },
    render
  }
}
