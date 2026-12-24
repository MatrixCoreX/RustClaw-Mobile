import {t} from './i18n.mjs'

export function setupUpdates({$,click,request}){
  let result=null, checking=false, enabled=false
  function render(){
    const {latest,failed,available,remind,website}=result || {}
    $('updateStatus').textContent=checking ? t('正在检查更新…','Checking for updates…')
      : failed ? t('暂时无法检查，请重试或查看发布页。','Check failed. Retry or visit the releases page.')
      : available ? t('有新版本 ','New version available · ')+latest
      : latest ? (latest===$('installedVersion').textContent ? t('已是最新版本','You’re up to date')
        : t('暂无更新，公开版本为 ','No update available. Public release · ')+latest)
      : ''
    $('checkUpdate').disabled=checking
    $('releasePage').hidden=checking || !(available || failed)
    $('websitePage').hidden=!!(website && available)
    $('releasePage').textContent=website && available?t('从官网更新','Update from website')
      : available?t('前往更新','Get update'):t('查看发布页','View releases')
    $('updateBanner').hidden=!available || !remind
    $('updateTitle').textContent=available?t('发现新版本 ','Update available · ')+latest:''
  }
  async function check(manual){
    if(!enabled || checking)return
    checking=true
    if(manual || !result)render()
    try{result=await request('checkUpdate',{manual})}
    catch{result={failed:true}}
    finally{checking=false;render()}
  }
  click('websitePage',()=>Host.openWebsite())
  click('checkUpdate',()=>check(true))
  click('updateLater',async()=>{
    const version=result.latest
    result.remind=false
    render()
    await request('updateLater',{version})
  })
  for(const id of ['releasePage','updateOpen'])click(id,()=>Host.openRelease())
  return {
    start(state){
      enabled=!!state.version && !state.nodes.lab
      if(!enabled)return
      $('updates').hidden=false
      $('installedVersion').textContent=state.version
      window.resumeUpdates=()=>check(false)
      check(false)
    },
    render
  }
}
