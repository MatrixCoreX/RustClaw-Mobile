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
        protect(){},needsAlerts(){return false},
        appearance(){
          const {palette='console',mode='system'}=JSON.parse(sessionStorage.appearance || '{}')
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
              value={language,languageMode,mediaTarget:'f'.repeat(32),nodes,pulse,name:'Mobile',settings:{ready:false},history:'[]'}
              break
            }
            case 'heartbeatNode':
              if(input.action==='remove'){delete nodes.custom;nodes.selected=presets[0]}
              else {
                if(input.action==='custom')nodes.custom=input.url
                nodes.selected=input.url
              }
              value=nodes;break
            case 'checkNode':value=123;break
            case 'language':
              sessionStorage.languageMode=input.language
              value=input.language==='system' ? sessionStorage.phoneLanguage || 'zh' : input.language
              break
            case 'pulse':value=pulse;break
            case 'deviceKey':value='';break
            case 'relayEnable':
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
    await page.locator('nav [data-tab=chat][aria-current=page]').waitFor()
    await page.locator('nav [data-tab=settings]').click()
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
    assert.equal(await page.locator('#mediaTarget').innerText(),'f'.repeat(32))
    assert.equal(await page.locator('#receiveMedia').innerText(),'验证任务码')
    assert.equal(await page.locator('#receiver input').count(),0)
    const guide=page.locator('.wakeGuide')
    const steps=guide.locator('ol')
    const checkGuide=async lang=>{
      const zh=lang==='zh'
      assert.match(await guide.locator('summary').innerText(),zh?/开发者模式.*保持唤醒.*接通电源.*不要锁屏/:/Developer options.*Stay awake.*plugged in and unlocked/)
      await steps.waitFor()
      assert.equal(await steps.locator('li').count(),3)
      assert.match(await steps.innerText(),zh?/版本号.*7 次/:/Build number.*7 times/)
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
    assert.equal(await page.locator('#receiveMedia').innerText(),'Verify invitation')
    assert.ok(await page.locator('#receiver').evaluate(el=>el.scrollWidth<=el.clientWidth))
    await guide.locator('summary').click()
    assert.ok(await steps.isHidden())
    assert.ok(!await page.evaluate(()=>calls.includes('language')))
    await reopen('en')
    await checkLanguage('system','en-US')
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
    assert.equal(await page.locator('#toggle').innerText(),'停止心跳')
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'zh-'+width+'.png')})
    await page.locator('.nodeChoice').nth(1).click()
    await page.locator('#nodeResult').waitFor()
    assert.match(await current.innerText(),/second/)
    await page.locator('[data-language=en]').click()
    await page.getByText('NNI heartbeat node',{exact:true}).waitFor()
    assert.equal(await page.locator('.palettes [aria-pressed=true]').innerText(),'Console')
    assert.equal(await page.locator('.appearance .seg [aria-pressed=true]').innerText(),'System')
    await choose('mode',opposite)
    await appearance('console',opposite,opposite)
    await choose('mode','system')
    assert.equal(await page.locator('#toggle').innerText(),'Stop heartbeat')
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
    await page.locator('#quotaEnable').click()
    await page.getByText('100 / 100 calls',{exact:true}).waitFor()
    await page.locator('#quotaRefresh').click()
    await page.getByText('98 / 100 calls',{exact:true}).waitFor()
    await page.locator('nav [data-tab=chat]').click()
    assert.match(await page.locator('#tip').innerText(),/MiniMax/)
    assert.ok(await page.locator('#configure').isHidden())
    await page.locator('nav [data-tab=assets]').click()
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
    await page.locator('#openHeartbeat').click()
    assert.equal(await page.locator('#title').innerText(),'Settings')
    await page.locator('[data-language=zh]').click()
    await page.getByText('NNI 心跳节点',{exact:true}).waitFor()
    await page.getByText('98 / 100 次',{exact:true}).waitFor()
    assert.ok(!await page.evaluate(()=>calls.some(op=>['start','stop','bind','wallet','trade','transfer'].includes(op))))
    assert.deepEqual(errors,[])
    console.log('Wake guide, system language, overrides, appearance, settings, quota and separate currency rows passed at',width,colorScheme)
    await page.close()
  }
} finally {await browser.close()}
