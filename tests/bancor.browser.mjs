// Run against extracted CI assets. The bridge is isolated from real accounts and trades.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const url=pathToFileURL(resolve(process.argv[2] || 'out/assets','index.html')).href
const sample=process.env.CANDLE_SAMPLE?JSON.parse(readFileSync(process.env.CANDLE_SAMPLE)).data:null
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'})
try{
  for(const [width,height,language,palette,dark] of [[393,852,'zh','console',true],[320,640,'en','classic',false],
    [360,720,'zh','classic',true],[412,848,'en','console',false]]){
    const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
    const errors=[]
    page.on('pageerror',err=>errors.push(err.message))
    page.setDefaultTimeout(4000)
    await page.addInitScript(({language,palette,dark,sample})=>{
      window.calls=[]
      window.Host={
        appearance:()=>JSON.stringify({palette,dark,mode:dark?'dark':'light'}),
        localMediaHost:()=>'',mediaReady(){},protect(){},needsAlerts:()=>false,
        request(id,op,raw){
          window.calls.push(op)
          const reply=msg=>window.receive(id,JSON.stringify(msg))
          const value=v=>reply({value:v})
          const market={aic_reserve:'50089204.11761961',usd_reserve:'998.21909494',activation_fund:{usd_balance:'500'},
            activation_fund_liquidity:{enabled:true,strategy:'dynamic_balance_v1',interval_seconds:600,
              target_bancor_share_percentage:'50',deadband_percentage:'1'},
            marginal_price_usd_per_aic:'0.00001992',daily_marginal_price:{change_percent:'0.00'},fee_bps:50,
            market_id:sample?.market_id||'pool',version:sample?.market_version||7}
          switch(op){
            case 'init':return value({language,languageMode:'system',name:'Mobile',history:'[]',version:'1.0.0',
              settings:{ready:false},nodes:{presets:[]},pulse:{active:false}})
            case 'checkUpdate':return value({available:false})
            case 'market':return value(market)
            case 'quote':return value({side:'buy',input_units:'100000000',output_units:'200000000',
              min_output_units:'190000000',fee_units:'1',price_impact_bps:1})
            case 'candles':{
              const {interval,count}=JSON.parse(raw)
              if(interval===14400 && sample)return value(sample)
              if(interval===900){window.late=()=>value({candles:[]});return}
              if(interval===300 && !window.retry){window.retry=true;return reply({error:'Offline'})}
              if(interval===86400)return value({candles:[]})
              const candles=Array.from({length:interval===300?1:count},(_,i)=>{
                const start=1798329600+interval*i
                const p=n=>(19928800+n*10).toString().padStart(12,'0')
                const price=n=>'0.'+p(n)
                const move=interval===300?0:i%2?1:-1
                return {bucket_start_unix:start,bucket_end_unix:start+interval,trade_count:Math.abs(move),
                  open:price(i),close:price(i+move),high:price(i+2*Math.abs(move)),low:price(i-2*Math.abs(move)),
                  aic_volume:move?'1234.12345678':'0'}
              })
              return value({interval_seconds:interval,candles,market_id:market.market_id,market_version:market.version})
            }
            default:throw Error('Unexpected operation '+op)
          }
        }
      }
    },{language,palette,dark,sample})
    await page.goto(url)
    await page.click('nav [data-tab=bancor]')
    const plot=page.locator('#plot')
    const bars=plot.locator('g.bar')
    await bars.first().waitFor()
    assert.equal(await bars.count(),32)
    const layout=async()=>{
      assert.ok(await page.evaluate(()=>['#tradeScroll','#periods','#ohlc','.chart','#poolGuide'].every(id=>{
        const el=document.querySelector(id)
        return el.scrollWidth<=el.clientWidth
      })))
      assert.ok(await plot.evaluate(svg=>Array.from(svg.querySelectorAll('text')).every(el=>{
        const b=el.getBBox()
        return b.x>=-1 && b.x+b.width<=svg.clientWidth+1 && b.y>0 && b.y+b.height<=svg.clientHeight+1
      })))
    }
    await layout()
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'chart-'+width+'.png')})
    await plot.tap({position:{x:30,y:56}})
    assert.equal(await page.locator('#overview').isVisible(),true)
    await plot.press('Home')
    assert.equal(await plot.getAttribute('aria-valuenow'),'1')
    await page.click('#overview')
    await page.click('#zoomIn')
    assert.equal(await bars.count(),16)
    await page.click('#zoomOut')
    assert.equal(await bars.count(),32)
    await page.click('#chartToggle')
    assert.ok(await plot.isHidden())
    await page.fill('#pay','1')
    await page.click('#preview')
    await page.locator('#quote .stat').first().waitFor()
    const guide=page.locator('#poolGuide')
    const summary=guide.locator('summary')
    assert.ok(await page.locator('#poolRule').isHidden())
    const calls=await page.evaluate(()=>window.calls.slice())
    await summary.tap()
    await page.locator('#poolRule').waitFor()
    assert.match(await guide.innerText(),language==='zh'?/恒定乘积/:/nearly constant/)
    assert.match(await page.innerText('#poolRule'),language==='zh'?/10 分钟.*50%.*1%/:/10 min.*50%.*1%/)
    assert.ok(await guide.evaluate(el=>el.scrollWidth<=el.clientWidth))
    if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,'pools-'+width+'.png')})
    await summary.tap()
    assert.ok(await page.locator('#poolRule').isHidden())
    assert.deepEqual(await page.evaluate(()=>window.calls),calls)
    assert.equal(await page.inputValue('#pay'),'1')
    assert.equal(await page.locator('#quote .stat').count(),4)
    await page.click('#chartToggle')
    const period=n=>page.click('[data-seconds="'+n+'"]')
    await period(900)
    await period(3600)
    await page.evaluate(()=>window.late())
    assert.equal(await plot.locator('.volBar').count(),32)
    assert.equal(await plot.locator('.bar.loss').count(),16)
    assert.equal(await plot.locator('.bar.gain').count(),16)
    await layout()
    await page.locator('#plot').scrollIntoViewIfNeeded()
    const box=await plot.boundingBox()
    await page.mouse.move(box.x+10,box.y+50)
    await page.mouse.down()
    await page.mouse.move(box.x+125,box.y+50,{steps:5})
    await page.mouse.up()
    assert.ok(Number(await plot.getAttribute('aria-valuenow'))>5)
    assert.match(await page.innerText('#volume'),/1,234\.12345678 AIC/)
    await period(86400)
    assert.match(await page.innerText('#chartHint'),/暂无行情|No data/)
    await period(300)
    assert.match(await page.innerText('#chartHint'),/加载失败|unavailable/)
    await page.click('#retryChart')
    assert.equal(await bars.count(),1)
    assert.match(await page.innerText('#volume'),/无成交|No trades/)
    await page.setViewportSize({width:740,height:360})
    await plot.waitFor()
    // Wait for ResizeObserver to lay out the new viewport before reading SVG bounds.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    await layout()
    assert.equal(await page.inputValue('#pay'),'1')
    assert.equal(await page.locator('#quote .stat').count(),4)
    assert.deepEqual(await page.evaluate(()=>window.calls.filter(op=>['market','quote','trade'].includes(op))),['market','quote'])
    assert.deepEqual(errors,[])
    console.log(width,language,palette,'chart, interaction, retry, rotation and quote isolation OK')
    await page.close()
  }
}finally{await browser.close()}
