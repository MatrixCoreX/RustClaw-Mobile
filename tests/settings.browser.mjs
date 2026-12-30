// Run on the bundled APK assets with a local bridge fixture. No account or device access.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const url=pathToFileURL(resolve(process.argv[2] || 'out/assets','index.html')).href
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'})
try {
  for(const [width,height,colorScheme] of [[393,800,'light'],[320,600,'dark'],[412,848,'dark']]){
    const page=await browser.newPage({viewport:{width,height},colorScheme})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(3500)
    await page.addInitScript(()=>{
      const presets=['https://primary.example.org','https://second.example.org']
      const nodes={presets,selected:presets[0]}
      const pulse={active:true,confirmed:true,bound:true,time:Math.floor(Date.now()/1000),count:27,eligible:true}
      window.calls=[]
      window.Host={
        openRelease(){window.releaseOpens=(window.releaseOpens || 0)+1},
        openWebsite(){window.websiteOpened=true},
        mediaReady(){window.inboxReady=true},
        stopAdminMedia(){window.mediaProgress('',0,0)},
        protect(){},needsAlerts(){return false},
        localMediaHost(text){
          return text.includes('MEDIA1.')?'invitation':text.includes('https://v.douyin.com/')?'v.douyin.com':''
        },
        appearance(){
          const {palette='console',mode='dark'}=JSON.parse(sessionStorage.appearance || '{}')
          const dark=mode==='dark' || (mode==='system' && matchMedia('(prefers-color-scheme:dark)').matches)
          return JSON.stringify({palette,mode,dark})
        },
        setAppearance(palette,mode){sessionStorage.appearance=JSON.stringify({palette,mode})},
        request(id,op,raw){
          const input=JSON.parse(raw)
          window.calls.push(op)
          let value
          switch(op){
            case 'init':{
              const languageMode=sessionStorage.languageMode || 'system'
              const language=languageMode==='system' ? sessionStorage.phoneLanguage || 'zh' : languageMode
              value={language,languageMode,version:'1.9.9',taskMB:500,imageMB:24,adminDir:'Download/AdminMedia/',nodes,pulse,name:'Mobile',settings:{ready:false},history:'[]',
                verification:{model:'Test 123',android:'14',box:true},phoneBrand:'Redmi',manufacturer:'Xiaomi',edgeMedia:sessionStorage.media==='true'}
              break
            }
            case 'checkUpdate':
              window.manualUpdate=input.manual
              value=window.release || {latest:'1.10.0',available:true,remind:!window.later}
              break
            case 'updateSetting':
              window.setting=input
              value={latest:'1.10.0',available:true,remind:false,[input.key]:input.enabled};break
            case 'downloadUpdate':
              if(window.metered && !input.allowData){
                value={latest:'1.10.0',available:true,remind:true,size:5000000,phase:'waiting',confirmData:true};break
              }
              window.grant=input.allowData
              value={latest:'1.10.0',available:true,remind:true,size:5000000,done:2500000,phase:'downloading'};break
            case 'updateStatus':
              value={latest:'1.10.0',available:true,remind:true,phase:'ready'};break
            case 'installUpdate':window.install=input.version;value={status:'opened'};break
            case 'updateLater':window.later=input.version;value=true;break
            case 'heartbeatNode':
              if(input.action==='remove'){delete nodes.custom;nodes.selected=presets[0]}
              else {
                if(input.action==='custom')nodes.custom=input.url
                nodes.selected=input.url
              }
              value=nodes;break
            case 'nniRead':
              if(input.action==='my_rewards')value={total_reward_aic:'8912.04000000',reward_grant_count:0,records:[]}
              else if(input.action==='supply')value={asset_supplies:[{asset:'AIC',total_issued:'56780000'}]}
              else if(input.action==='network_stats')value={network_rewards:{total_distributed_reward_aic:'6780000',settled_period_count:757}}
              else throw Error('Unexpected NNI action')
              break
            case 'checkNode':value=123;break
            case 'check':
              value=input.name==='claim'?{status:'unbound'}:
                {status:'ok',name:input.name,metrics:{width:393,scroll:340}}
              break
            case 'checkHistory':value=[{status:'ok',name:'browse',remote:false,elapsed:120,at:1893400000,metrics:{scroll:340}}];break
            case 'ocr':value={status:'ok',text:'Local file 12345'};break
            case 'language':
              sessionStorage.languageMode=input.language
              value=input.language==='system' ? sessionStorage.phoneLanguage || 'zh' : input.language
              break
            case 'edgeMedia':
              if(window.unbound){value='unbound';break}
              sessionStorage.media=String(input.allow);value=input.allow?'on':'off';break
            case 'mediaLog':value=[{site:'example.org',at:1893400000,admin:true,status:'saved',saved:1,received:31000},
              {site:'example.org',at:1893300000,admin:false,status:'stopped',saved:0,received:4500}];break
            case 'saveLocal':window.localShare=input;value={status:'saved',total:1,saved:1,gallery:true,bytes:1000};break
            case 'history':
              if(window.rejectHistory){setTimeout(()=>window.receive(id,JSON.stringify({error:'Save failed'})),10);return}
              window.savedItems=input.items;value=true;break
            case 'chat':{
              window.chatInput=input
              if(window.empty){
                setTimeout(()=>window.receive(id,JSON.stringify({error:'No allowance',error_code:'daily_quota'})),10)
                return
              }
              const q=input.messages.at(-1).content
              if(input.observations)value='模型回答 '+input.observations
              else if(q==='你好')value='Hello'
              else value={queries:[{actions:q.includes('总量')?['supply','network']:['rewards']}]}
              break
            }
            case 'pulse':value=pulse;break
            case 'deviceKey':value=window.testDeviceKey||'';break
            case 'relayEnable':
              if(window.denied){setTimeout(()=>window.receive(id, JSON.stringify({error:'Device blocked'})),10);return}
              value={settings:{relay:true,ready:true,directReady:false},usage:{remaining:100,daily:100,reset:1893456000}}
              break
            case 'relayQuota':value={remaining:98,daily:100,reset:1893456000};break
            case 'market':value={aic_reserve:'123456789.12345678',usd_reserve:'100000.75',activation_fund:{usd_balance:'987.65'},marginal_price_usd_per_aic:'1',daily_marginal_price:{change_percent:0},fee_bps:30};break
            case 'candles':value={candles:[]};break
            default:throw Error('unexpected operation '+op)
          }
          setTimeout(()=>window.receive(id,JSON.stringify({value})),10)
        }
      }
    })
    await page.goto(url)
    await page.locator('#updateBanner').waitFor()
    assert.equal(await page.evaluate(()=>window.manualUpdate),false)
    assert.equal(await page.evaluate(()=>window.releaseOpens),undefined)
    assert.ok(await page.locator('dialog').isHidden())
    assert.ok(await page.locator('#mediaBadge').isHidden())
    await page.locator('nav [data-tab=chat][aria-current=page]').waitFor()
    await page.locator('nav [data-tab=settings]').click()
    const checkHeartbeatOrder=async()=>{
      assert.match(await page.locator('#verifyModel').textContent(),/Redmi · Test 123 · Android 14/)
      assert.match(await page.locator('#verifyPaths').textContent(),/StrongBox/)
      assert.doesNotMatch(await page.locator('#verifyPaths').textContent(),/HMS|小米可信设备|Xiaomi/)
      const cards=page.locator('#settings > .nodes, #settings > .presence, #settings > #checks')
      assert.equal(await cards.count(),3)
      assert.equal(await page.locator('#settings > .nodes + .presence + #checks').count(),1)
      assert.ok(await cards.evaluateAll(([nodes,presence,checks])=>
        nodes.getBoundingClientRect().bottom<=presence.getBoundingClientRect().top &&
        presence.getBoundingClientRect().bottom<=checks.getBoundingClientRect().top))
    }
    const checkLanguage=async(mode,lang)=>{
      await page.locator(`[data-language="${mode}"][aria-pressed=true]`).waitFor()
      assert.equal(await page.locator('html').getAttribute('lang'),lang)
      assert.equal(await page.locator('#title').innerText(),lang==='zh-CN'?'设置':'Settings')
      assert.equal(await page.locator('[data-language=system]').innerText(),lang==='zh-CN'?'跟随系统':'System')
      assert.ok(await page.locator('.languageCard button').evaluateAll(buttons=>buttons.every(b=>b.scrollWidth<=b.clientWidth)))
    }
    const reopen=async phoneLanguage=>{
      await page.evaluate(value=>sessionStorage.phoneLanguage=value,phoneLanguage)
      await page.reload()
      await page.locator('nav [data-tab=chat][aria-current=page]').waitFor()
      await page.locator('nav [data-tab=settings]').click()
    }
    await checkLanguage('system','zh-CN')
    assert.equal(await page.locator('.palettes [aria-pressed=true]').innerText(),'默认')
    assert.equal(await page.locator('.appearance .seg [aria-pressed=true]').innerText(),'深色')
    assert.equal(await page.locator('html').getAttribute('data-theme'),'dark')
    assert.equal(await page.locator('#installedVersion').innerText(),'1.9.9')
    assert.match(await page.locator('#updateTitle').innerText(),/1\.10\.0/)
    assert.ok(await page.locator('#updateBanner').evaluate(el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().bottom<=document.querySelector('main').getBoundingClientRect().top))
    await page.locator('#updateLater').click()
    await page.waitForFunction(()=>window.later==='1.10.0')
    await page.evaluate(()=>window.resumeUpdates())
    assert.ok(await page.locator('#updateBanner').isHidden())
    assert.equal(await page.evaluate(()=>window.releaseOpens),undefined)
    await page.locator('#releasePage').click()
    assert.equal(await page.evaluate(()=>window.releaseOpens),1)
    await page.locator('#autoDownload').click()
    await page.waitForSelector('#autoDownload[aria-checked=false]:enabled')
    assert.equal(await page.locator('#wifiOnly').isDisabled(),true)
    assert.deepEqual(await page.evaluate(()=>window.setting),{key:'autoDownload',enabled:false})
    await page.locator('#autoDownload').click()
    await page.waitForSelector('#autoDownload[aria-checked=true]:enabled')
    assert.equal(await page.locator('#wifiOnly').isDisabled(),false)
    await page.locator('#websitePage').click()
    assert.equal(await page.evaluate(()=>window.websiteOpened),true)
    await page.evaluate(()=>window.release={website:true,latest:'1.10.0',available:true,remind:false})
    await page.locator('#checkUpdate').click()
    await page.locator('#releasePage').getByText('从官网更新').waitFor()
    assert.ok(await page.locator('#websitePage').isHidden())
    await page.evaluate(()=>window.release={failed:true})
    await page.locator('#checkUpdate').click()
    await page.locator('#releasePage').getByText('查看发布页').waitFor()
    assert.equal(await page.evaluate(()=>window.manualUpdate),true)
    assert.match(await page.locator('#updateStatus').innerText(),/无法检查/)
    await page.evaluate(()=>window.release={latest:'1.9.9',available:false})
    await page.locator('#checkUpdate').click()
    await page.getByText('已是最新版本',{exact:true}).waitFor()
    assert.ok(await page.locator('#releasePage').isHidden())
    await page.evaluate(()=>window.release={latest:'1.8.0',available:false})
    await page.locator('#checkUpdate').click()
    await page.locator('#updateStatus').getByText(/1\.8\.0/).waitFor()
    assert.ok(await page.locator('#updateBanner').isHidden())
    assert.equal(await page.evaluate(()=>calls.some(op=>['check','start','bind'].includes(op))),false)
    await page.locator('#checks > summary').click()
    assert.equal(await page.locator('#checkList button').count(),9)
    await page.locator('#test-browse').click()
    await page.locator('#checkOutput').getByText(/340 px/).waitFor()
    await page.locator('#claimCheck').click()
    await page.locator('#checkOutput').getByText(/绑定本机/).waitFor()
    await page.locator('#checkHistory summary').click()
    await page.locator('#checkRows').getByText(/本机.*120 ms/).waitFor()
    await page.locator('#checks > summary').click()
    await page.locator('#localAI > summary').click()
    await page.locator('#ocr').click()
    await page.locator('#aiText').getByText('Local file 12345').waitFor()
    await page.locator('#clearAI').click()
    assert.equal(await page.locator('#aiText').textContent(),'')
    await page.locator('#localAI > summary').click()
    assert.equal(await page.evaluate(()=>calls.some(op=>['chat','start','bind'].includes(op))),false)
    assert.equal(await page.locator('#mediaTarget,#copyReceiver,#receiveMedia').count(),0)
    const direct=page.locator('#directReceive')
    assert.equal(await direct.getAttribute('aria-checked'),'false')
    await direct.click()
    assert.equal(await direct.getAttribute('aria-checked'),'false')
    await page.locator('#close').click()
    assert.equal(await direct.getAttribute('aria-checked'),'false')
    await direct.click()
    assert.match(await page.locator('#form').innerText(),/500 MB/)
    assert.match(await page.locator('#form').innerText(),/移动流量/)
    await page.evaluate(()=>window.unbound=true)
    await page.getByText('同意并开启',{exact:true}).click()
    await page.locator('#error').getByText(/绑定本机账户/).waitFor()
    assert.equal(await direct.getAttribute('aria-checked'),'false')
    await page.evaluate(()=>window.unbound=false)
    await page.getByText('同意并开启',{exact:true}).click()
    await page.locator('#directReceive[aria-checked=true]').waitFor()
    await reopen('zh')
    assert.equal(await direct.getAttribute('aria-checked'),'true')
    const assertNoQueueLabels=async()=>{
      for(const selector of ['#mediaBadge','#mediaState']){
        const label=page.locator(selector)
        assert.equal(await label.textContent(),'')
        assert.ok(await label.isHidden())
      }
      assert.equal(await direct.getAttribute('aria-checked'),'true')
    }
    await assertNoQueueLabels()
    await page.evaluate(()=>window.mediaQueueState('paused'))
    await assertNoQueueLabels()
    await page.evaluate(()=>window.mediaQueueState('rejected'))
    await assertNoQueueLabels()
    assert.match(await page.locator('#mediaDetail').innerText(),/检查系统时间/)
    await page.evaluate(()=>window.mediaQueueState('retry'))
    await assertNoQueueLabels()
    assert.match(await page.locator('#mediaDetail').innerText(),/重试/)
    await page.evaluate(()=>window.mediaQueueState('reporting'))
    assert.equal(await page.locator('#mediaBadge').innerText(),'回报中')
    assert.equal(await page.locator('#mediaState').innerText(),'回报中')
    await page.evaluate(()=>window.mediaQueueState('waiting'))
    await assertNoQueueLabels()
    assert.ok(await page.locator('#mediaDetail').isHidden())
    assert.equal(await page.locator('#adminDir').innerText(),'Download/AdminMedia/')
    await page.locator('nav [data-tab=chat]').click()
    await page.locator('#input').fill('保留这段草稿')
    assert.ok(await page.evaluate(()=>window.inboxReady))
    await page.evaluate(()=>window.mediaProgress('example.org',1,2))
    assert.equal(await page.locator('#input').inputValue(),'保留这段草稿')
    assert.ok(await page.locator('dialog').isHidden())
    assert.ok(await page.locator('#input').isEditable())
    await page.locator('#mediaBadge').click()
    assert.ok(await page.locator('#adminProgress').isVisible())
    assert.match(await page.locator('#adminStatus').innerText(),/1 \/ 2/)
    assert.equal(await page.locator('#mediaBadge').innerText(),'下载中')
    assert.ok(await page.locator('header').evaluate(el=>el.scrollWidth<=el.clientWidth))
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'active-'+width+'.png')})
    await page.locator('#stopAdmin').click()
    await page.locator('#adminProgress').waitFor({state:'hidden'})
    await assertNoQueueLabels()
    await page.evaluate(()=>window.mediaProgress('example.org',1,1))
    assert.ok(await page.locator('dialog').isHidden())
    await page.evaluate(()=>window.mediaProgress('',0,0))
    assert.ok(!await page.evaluate(()=>calls.includes('edgeMedia')))
    await page.locator('nav [data-tab=chat]').click()
    assert.equal(await page.locator('#input').inputValue(),'保留这段草稿')
    await page.locator('#input').fill('')
    await page.locator('nav [data-tab=settings]').click()
    await page.locator('.mediaRecord').first().waitFor()
    assert.equal(await page.locator('.mediaRecord').count(),2)
    assert.match(await page.locator('#mediaRecords').innerText(),/31 KB/)
    if(process.env.SCREEN_DIR){
      await page.locator('#receiver').evaluate(el=>el.scrollIntoView({block:'start'}))
      await page.screenshot({path:resolve(process.env.SCREEN_DIR,'log-'+width+'.png')})
    }
    await page.locator('#mediaLog summary').click()
    await direct.click()
    await page.getByText(/媒体任务收益功能尚未上线/).waitFor()
    assert.doesNotMatch(await page.locator('#form').innerText(),/心跳|本机下载/)
    assert.equal(await page.locator('#heading').innerText(),'关闭会影响任务收益')
    assert.match(await page.locator('#form').innerText(),/收益功能上线后/)
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'disable-'+width+'.png')})
    await page.getByText('确认关闭',{exact:true}).click()
    await page.locator('#directReceive[aria-checked=false]').waitFor()
    assert.equal(await page.locator('#receiver input').count(),0)
    await page.evaluate(()=>window.mediaProgress('example.org',1,1))
    assert.ok(await page.locator('#mediaBadge').isHidden())
    const guide=page.locator('.wakeGuide')
    const steps=guide.locator('ol')
    const checkGuide=async lang=>{
      const zh=lang==='zh'
      assert.match(await guide.locator('summary').innerText(),zh?/无需开启 USB 调试.*自动锁屏.*充电/:/USB debugging can stay off.*screen timeout.*charging/)
      assert.match(await page.locator('.presence').innerText(),zh?/后台发送心跳.*无需开启 USB 调试或保持亮屏/:/background without USB debugging or a lit screen/)
      assert.match(await guide.locator('#wakeTimeout').innerText(),zh?/锁屏 → 自动锁屏/:/Lock screen → Sleep/)
      assert.match(await guide.locator('#wakeTimeout + .micro').innerText(),zh?/永不.*无需开启开发者选项.*最长时间/:/Never.*without Developer options.*longest/)
      assert.match(await guide.locator('h3 + .micro').innerText(),zh?/需要开启开发者选项.*USB 调试可以保持关闭/:/requires Developer options.*Leave USB debugging off/)
      assert.match(await steps.innerText(),zh?/开发者选项.*保持唤醒/:/Developer options.*Stay awake/)
      await steps.waitFor()
      assert.equal(await steps.locator('li').count(),3)
      assert.equal(await page.locator('#wakeBrand').inputValue(),'xiaomi')
      assert.match(await steps.innerText(),zh?/小米手机.*版本号.*7 次/:/Xiaomi.*MIUI version.*7 times/)
      assert.match(await guide.locator('p').innerText(),zh?/官方使用手册/:/official manual/)
      await page.click('#wakeBrand')
      assert.equal(await page.innerText('#choiceTitle'),zh?'手机品牌':'Phone brand')
      assert.match(await page.innerText('.choiceRow[aria-selected=true]'),/Redmi/)
      if(process.env.SCREEN_DIR)await page.screenshot({animations:'disabled',path:resolve(process.env.SCREEN_DIR,'picker-'+lang+'-'+width+'.png')})
      await page.fill('.choiceSearch input','HUAWEI')
      await page.press('.choiceSearch input','Enter')
      assert.equal(await page.inputValue('#wakeBrand'),'huawei')
      for(const option of await page.locator('#wakeBrand option').all()){
        await page.locator('#wakeBrand').selectOption(await option.getAttribute('value'))
        assert.match(await steps.innerText(),zh?/7 次/:/7 times/)
        assert.doesNotMatch(await steps.innerText(),/undefined/)
        const path=await guide.locator('#wakeTimeout').innerText()
        assert.match(path,zh?/设置/:/Settings/)
        if(await option.getAttribute('value')==='huawei')assert.match(path,zh?/显示和亮度 → 休眠/:/Display & brightness → Sleep/)
        if(await option.getAttribute('value')==='other')assert.match(path,zh?/搜索/:/Search/)
        assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth))
      }
      await page.locator('#wakeBrand').selectOption('xiaomi')
      assert.match(await steps.innerText(),zh?/拔掉电源/:/unplug/)
      assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth))
      assert.ok(await guide.locator('summary b').evaluate(el=>el.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(el).lineHeight))))
      if(process.env.SCREEN_DIR){
        await guide.evaluate(el=>el.scrollIntoView({block:'start'}))
        await page.screenshot({path:resolve(process.env.SCREEN_DIR,'wake-'+lang+'-'+width+'.png')})
      }
    }
    assert.ok(await steps.isHidden())
    await guide.locator('summary').click()
    await checkGuide('zh')
    await page.evaluate(()=>window.refreshSystemLanguage('en'))
    await checkLanguage('system','en-US')
    await checkGuide('en')
    assert.equal(await direct.innerText(),'Auto-accept media tasks')
    assert.ok(await page.locator('#receiver').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await guide.locator('summary').click()
    assert.ok(await steps.isHidden())
    assert.ok(!await page.evaluate(()=>calls.includes('language')))
    await reopen('en')
    await checkLanguage('system','en-US')
    await page.locator('#updateOpen').waitFor()
    assert.match(await page.locator('#updateTitle').innerText(),/Update available/)
    await page.evaluate(()=>window.metered=true)
    await page.locator('#updateOpen').click()
    await page.getByText('Use mobile data?',{exact:true}).waitFor()
    assert.equal(await page.evaluate(()=>window.grant),undefined)
    await page.locator('#form').getByText('Cancel',{exact:true}).click()
    await page.locator('#updateOpen').click()
    await page.locator('#form').getByText('Continue',{exact:true}).click()
    assert.equal(await page.evaluate(()=>window.grant),true)
    assert.equal(await page.evaluate(()=>window.releaseOpens),undefined)
    await page.locator('#updateTitle').getByText(/50%/).waitFor()
    await page.locator('#updateOpen').getByText('Install now').waitFor()
    assert.equal(await page.evaluate(()=>window.install),undefined)
    await page.locator('#updateOpen').click()
    assert.equal(await page.evaluate(()=>window.install),'1.10.0')
    await page.locator('#updateLater').click()
    // Pin English even though the current system language already displays English.
    await page.locator('[data-language=en]').click()
    await checkLanguage('en','en-US')
    await page.evaluate(()=>window.refreshSystemLanguage('zh'))
    await checkLanguage('en','en-US')
    await reopen('zh')
    await checkLanguage('en','en-US')
    await page.locator('[data-language=system]').click()
    await checkLanguage('system','zh-CN')
    await page.locator('[data-language=zh]').click()
    await checkLanguage('zh','zh-CN')
    await reopen('en')
    await checkLanguage('zh','zh-CN')
    await page.locator('[data-language=system]').click()
    await checkLanguage('system','en-US')
    await reopen('zh')
    await checkLanguage('system','zh-CN')
    const choose=async(key,value)=>page.locator(`.appearance [data-${key}="${value}"]`).click()
    const appearance=async(palette,mode,theme)=>{
      assert.deepEqual(await page.evaluate(()=>{
        const root=document.documentElement
        const selected=Array.from(document.querySelectorAll('.appearance [aria-pressed=true]'),
          b=>b.dataset.palette || b.dataset.mode)
        return [root.dataset.palette,getComputedStyle(root).colorScheme,...selected]
      }),[palette,theme,palette,mode])
      assert.ok(await page.locator('.appearance button').evaluateAll(buttons=>buttons.every(b=>b.scrollWidth<=b.clientWidth)))
      const accent=await page.locator('nav button.on').evaluate(b=>getComputedStyle(b).color)
      const dark=theme==='dark'
      assert.equal(accent,palette==='console' ? (dark?'rgb(255, 138, 76)':'rgb(0, 104, 216)')
                                             : (dark?'rgb(162, 231, 201)':'rgb(16, 98, 79)'))
    }
    await appearance('console','dark','dark')
    await choose('mode','system')
    await appearance('console','system',colorScheme)
    const opposite=colorScheme==='light'?'dark':'light'
    await page.emulateMedia({colorScheme:opposite})
    await page.evaluate(()=>window.refreshAppearance())
    await appearance('console','system',opposite)
    await choose('palette','classic')
    await choose('mode',opposite)
    await page.emulateMedia({colorScheme})
    await page.evaluate(()=>window.refreshAppearance())
    await appearance('classic',opposite,opposite)
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'classic-'+width+'.png')})
    await reopen('zh')
    await appearance('classic',opposite,opposite)
    await choose('mode',colorScheme)
    await choose('palette','console')
    await choose('mode','system')
    await appearance('console','system',colorScheme)
    const current=page.locator('#nodeList [aria-pressed=true]')
    assert.match(await current.innerText(),/primary/)
    assert.equal(await page.locator('#toggle').innerText(),'关闭奖励')
    assert.equal(await page.locator('.presence h2').innerText(),'奖励设置')
    await checkHeartbeatOrder()
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'zh-'+width+'.png')})
    await page.locator('.nodeChoice').nth(1).click()
    await page.locator('#nodeResult').waitFor()
    assert.match(await current.innerText(),/second/)
    await page.locator('[data-language=en]').click()
    await page.getByText('NNI heartbeat node',{exact:true}).waitFor()
    assert.equal(await page.locator('.palettes [aria-pressed=true]').innerText(),'Default')
    assert.equal(await page.locator('.appearance .seg [aria-pressed=true]').innerText(),'System')
    await choose('mode',opposite)
    await appearance('console',opposite,opposite)
    await choose('mode','system')
    assert.equal(await page.locator('#toggle').innerText(),'Disable rewards')
    assert.equal(await page.locator('.presence h2').innerText(),'Reward settings')
    await checkHeartbeatOrder()
    await page.locator('#checks > summary').click()
    assert.equal(await page.locator('#test-network').innerText(),'Connection quality')
    assert.ok(await page.locator('#checkList button').evaluateAll(bs=>bs.every(b=>b.scrollWidth<=b.clientWidth)))
    await page.locator('#checks > summary').click()
    assert.match(await current.innerText(),/second/)
    assert.ok(await page.evaluate(()=>['settings','nodeList'].every(id=>{
      const el=document.getElementById(id);return el.scrollWidth<=el.clientWidth
    }) && document.querySelector('nav').scrollWidth<=window.innerWidth))
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'en-'+width+'.png')})
    await page.locator('#checkNode').click()
    await page.getByText(/123 ms/).waitFor()
    await page.locator('#customNode').click()
    assert.equal(await page.locator('dialog').evaluate(d=>getComputedStyle(d).backgroundColor),
      colorScheme==='light'?'rgb(242, 242, 247)':'rgb(24, 29, 39)')
    await page.locator('#form input').fill('https://third.example.org')
    await page.locator('#form button').click()
    await page.locator('dialog').waitFor({state:'hidden'})
    assert.match(await current.innerText(),/third/)
    await page.locator('#removeNode').click()
    await page.locator('#form button').click()
    await page.locator('dialog').waitFor({state:'hidden'})
    assert.match(await current.innerText(),/primary/)
    assert.equal(await page.evaluate(()=>calls.includes('relayEnable')),false)
    assert.match(await page.locator('#quotaEnable').innerText(),/one tap/)
    await page.locator('#modelSettings').click()
    await page.locator('dialog').getByText('Set up LLM in one tap',{exact:true}).waitFor()
    await page.locator('#close').click()
    await page.evaluate(()=>window.denied=true)
    await page.locator('#quotaEnable').click()
    await page.getByText('Device blocked',{exact:true}).waitFor()
    assert.ok(await page.locator('#quotaNumbers').isHidden())
    await page.evaluate(()=>window.denied=false)
    if(width===320){
      await page.locator('#modelSettings').click()
      await page.locator('dialog').getByText('Set up LLM in one tap',{exact:true}).click()
      await page.locator('dialog').waitFor({state:'hidden'})
    }else await page.locator('#quotaEnable').click()
    await page.getByText('100 / 100 calls',{exact:true}).waitFor()
    assert.equal(await page.evaluate(()=>calls.some(op=>['start','bind'].includes(op))),false)
    await page.locator('#quotaRefresh').click()
    await page.getByText('98 / 100 calls',{exact:true}).waitFor()
    await page.locator('nav [data-tab=chat]').click()
    assert.match(await page.locator('#tip').innerText(),/Device allowance/)
    const suggestions=page.locator('#suggestions button')
    const examples=page.locator('#suggestions')
    assert.ok(await examples.isHidden())
    await page.locator('#input').focus()
    assert.ok(await examples.isHidden())
    await page.locator('#input').click()
    await examples.waitFor()
    assert.equal(await suggestions.count(),3)
    assert.ok((await suggestions.allTextContents()).every(q=>/[a-z]/i.test(q)&&!/[一-龥]/.test(q)))
    assert.ok(await page.locator('#configure').isHidden())
    const pair=await page.evaluate(async()=>{
      const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
      const point=new Uint8Array(await crypto.subtle.exportKey('raw',key.publicKey))
      return window.testDeviceKey=Array.from(point.slice(1),b=>b.toString(16).padStart(2,'0')).join('')
    })
    await page.locator('nav [data-tab=assets]').click()
    await page.click('#deviceFormat')
    await page.click('.choiceRow:last-child')
    assert.equal(await page.textContent('#deviceKey'),pair)
    await page.click('#deviceFormat')
    await page.click('.choiceRow:first-child')
    assert.match(await page.textContent('#deviceKey'),/^[1-9A-HJ-NP-Za-km-z]{44,45}$/)
    const rows=async(a,b)=>{
      const top=await page.locator(a).boundingBox()
      const bottom=await page.locator(b).boundingBox()
      assert.ok(top.y+top.height<=bottom.y)
      assert.ok(top.x+top.width<=width && bottom.x+bottom.width<=width)
    }
    await page.locator('#aic').evaluate(el=>el.textContent='123456789.12345678')
    await page.locator('#usd').evaluate(el=>el.textContent='45678.09876543')
    await rows('#aic','#usd')
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'assets-'+width+'.png')})
    await page.locator('nav [data-tab=bancor]').click()
    await page.getByText('123,456,789.12345678 AIC',{exact:true}).waitFor()
    await rows('#reserveAic','#reserveUsd')
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'bancor-'+width+'.png')})
    await page.locator('nav [data-tab=assets]').click()
    await page.locator('#assets').getByText('Rewards',{exact:true}).waitFor()
    assert.equal(await page.locator('#openHeartbeat').innerText(),'Reward settings')
    await page.locator('#openHeartbeat').click()
    assert.ok(await page.locator('.presence h2').evaluate(el=>{
      const bounds=el.getBoundingClientRect()
      return bounds.top>=document.querySelector('header').getBoundingClientRect().bottom &&
        bounds.bottom<=document.querySelector('nav').getBoundingClientRect().top
    }))
    assert.equal(await page.locator('#title').innerText(),'Settings')
    await page.locator('[data-language=zh]').click()
    await page.getByText('NNI 心跳节点',{exact:true}).waitFor()
    await page.getByText('98 / 100 次',{exact:true}).waitFor()
    await page.locator('nav [data-tab=assets]').click()
    await page.locator('#assets').getByText('奖励',{exact:true}).waitFor()
    assert.equal(await page.locator('#openHeartbeat').innerText(),'奖励设置')
    await page.locator('nav [data-tab=chat]').click()
    assert.ok(await examples.isHidden())
    const share='复制这条分享 https://v.douyin.com/abc/ 打开应用'
    await page.locator('#input').fill('MEDIA1.test.signature')
    await page.locator('#send').click()
    assert.ok(!await page.evaluate(()=>calls.includes('chat')||calls.includes('saveLocal')))
    await page.locator('#input').fill(share)
    assert.equal(await page.locator('#send').innerText(),'保存')
    await page.locator('#send').click()
    await page.getByText(/已保存 1 \/ 1/).waitFor()
    assert.deepEqual(await page.evaluate(()=>localShare),{share})
    assert.ok(!await page.evaluate(()=>calls.includes('chat')))
    assert.ok(await examples.isHidden())
    await page.locator('#input').click()
    await examples.waitFor()
    await page.locator('#input').fill('保留草稿')
    assert.ok(await examples.isHidden())
    await page.locator('#input').click()
    assert.ok(await examples.isHidden())
    await page.locator('#input').blur()
    assert.equal(await page.locator('#input').inputValue(),'保留草稿')
    await page.locator('#input').fill('')
    assert.equal(await page.locator('.composer button').count(),1)
    assert.ok(await examples.isHidden())
    await page.locator('#input').click()
    await examples.waitFor()
    const first=await suggestions.allTextContents()
    assert.equal(new Set(first).size,3)
    assert.ok(first.every(q=>/[一-龥]/.test(q)))
    await page.locator('#title').click()
    assert.ok(await examples.isHidden())
    await page.locator('#input').click()
    await examples.waitFor()
    const second=await suggestions.allTextContents()
    assert.ok(second.every(q=>!first.includes(q)))
    await rows('#input','#suggestions')
    assert.ok(await page.locator('#suggestions').evaluate(el=>el.scrollWidth<=el.clientWidth))
    assert.ok(!await page.evaluate(()=>calls.includes('chat')||calls.includes('nniRead')))
    // Exercise a real suggestion click. The fixture returns device rewards for each example.
    await suggestions.first().click()
    await page.locator('#turns .user').filter({hasText:second[0]}).waitFor()
    await page.locator('#turns .assistant').filter({hasText:'模型回答'}).waitFor()
    assert.equal(await page.locator('#input').inputValue(),'')
    assert.ok(await examples.isHidden())
    await page.locator('#input').fill('我挖了多少？')
    await page.locator('#send').click()
    await page.locator('#turns .assistant').last().filter({hasText:/模型回答.*8,912.04 AIC/}).waitFor()
    await page.locator('#input').fill('那昨天呢？')
    await page.locator('#send').click()
    await page.locator('#turns .assistant').filter({hasText:/模型回答.*昨天已结算奖励/}).waitFor()
    await page.locator('#input').fill('现在产生的总量多少')
    await page.locator('#send').click()
    await page.locator('#turns .assistant').filter({hasText:/模型回答.*56,780,000 AIC/}).waitFor()
    assert.equal(await page.evaluate(()=>calls.filter(x=>x==='chat').length),8)
    await page.locator('#input').fill('你好')
    await page.locator('#send').click()
    await page.getByText('Hello',{exact:true}).waitFor()
    assert.deepEqual(await page.evaluate(()=>chatInput.messages),[{role:'user',content:'你好'}])
    assert.ok(!await page.evaluate(()=>calls.some(op=>['start','stop','bind','wallet','trade','transfer'].includes(op))))
    const menu=page.locator('#turns .messageOptions')
    const size=await menu.count()
    await menu.last().click()
    await page.getByRole('button',{name:'取消',exact:true}).click()
    assert.equal(await menu.count(),size)
    await page.evaluate(()=>window.rejectHistory=true)
    await menu.last().click()
    await page.getByRole('button',{name:'仅删除这条消息'}).click()
    await page.getByText('Save failed',{exact:true}).waitFor()
    assert.equal(await menu.count(),size)
    await page.evaluate(()=>window.rejectHistory=false)
    await page.getByRole('button',{name:'仅删除这条消息'}).click()
    await page.locator('dialog').waitFor({state:'hidden'})
    assert.equal(await menu.count(),size-1)
    assert.equal(await page.evaluate(()=>savedItems.at(-1).content),'你好')
    await menu.nth(size-3).click()
    await page.getByRole('button',{name:'删除这轮问答'}).click()
    await page.locator('dialog').waitFor({state:'hidden'})
    assert.equal(await menu.count(),size-3)
    assert.ok(!await page.evaluate(()=>savedItems.some(m=>m.content.includes('现在产生的总量'))))
    await page.evaluate(()=>window.empty=true)
    await page.locator('#input').fill('测试额度')
    await page.locator('#send').click()
    await page.locator('#emptyQuota').waitFor()
    assert.ok(await page.locator('#suggestions').isHidden())
    assert.equal(await page.locator('#input').inputValue(),'测试额度')
    await page.locator('#ownModel').click()
    await page.getByText('API Key',{exact:true}).waitFor()
    await page.locator('#close').click()
    assert.equal(await page.locator('#input').inputValue(),'测试额度')
    assert.deepEqual(errors,[])
    console.log('Consent and revocation, history, local media isolation, settings and balances passed at',width,colorScheme)
    await page.close()
  }
} finally {await browser.close()}
