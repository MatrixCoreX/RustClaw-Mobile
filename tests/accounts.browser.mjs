// Run the shipped assets against disposable addresses. No keys or funds cross the bridge.
import assert from 'node:assert/strict'
import {generateWallet} from './wallet-fixture.mjs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const url=pathToFileURL(resolve(process.argv[2]||'out/assets','index.html')).href
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
try{
  for(const [width,height,language,dark] of [[393,852,'zh',true],[320,640,'en',false],[360,720,'zh',false]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(5000)
    const [first,second,watch]=[0,1,2].map(()=>generateWallet().pub)
    const zh=language==='zh'
    await page.addInitScript(({first,second,language,dark})=>{
      let bound=first
      window.ops=[]
      window.Host={
        appearance:()=>JSON.stringify({palette:'console',dark,mode:dark?'dark':'light'}),
        mediaReady(){},protect(){},needsAlerts:()=>false,localMediaHost:()=>'',
        request(id,op,raw){
          const data=JSON.parse(raw)
          window.ops.push({op,data})
          const reply=message=>window.receive(id,JSON.stringify(message))
          const ok=value=>reply({value})
          const pulse={active:true,bound:true,boundOwner:bound,confirmed:true}
          switch(op){
            case 'init':return ok({owner:first,wallets:[first],address:first,watchOnly:false,hasWallet:true,pulse,
              language,languageMode:'system',name:'Mobile',history:'[]',version:'1.0.0',settings:{ready:false},nodes:{presets:[]}})
            case 'checkUpdate':return ok({available:false})
            case 'deviceKey':return ok('')
            case 'pulse':return ok(pulse)
            case 'market':return ok({fee_bps:50})
            case 'candles':return ok({candles:[]})
            case 'watch':return ok(true)
            case 'walletImport':return ok(second)
            case 'walletBackup':return ok(true)
            case 'walletRebind':
              if(!window.approve)return reply({error:'Cancelled'})
              if(data.previous!==first || data.target!==second)throw Error('Wrong target')
              bound=second
              return ok(bound)
            case 'balance':{
              const usd=data.pub===second?'25':'9'
              return ok({account:{address:data.pub,aic_balance:'3',aic_balance_units:'300000000',usd_balance:usd,
                usd_balance_units:usd+'00000000'},activity:{transactions:[]}})
            }
            case 'quote':return ok({side:'buy',input_units:'100000000',output_units:'200000000',
              min_output_units:'199000000',fee_units:'500000',fee_bps:50,price_impact_bps:1})
            case 'trade':{
              const trade={task_id:'trade-task',quote_id:'quote'}
              return ok({...trade,signing_payload:JSON.stringify({...trade,schema_version:2,server_identity:'nni-server-v1',
                authorization_mode:'asset_owner',action:'nni_bancor_trade',asset_owner_pubkey:data.asset_owner_pubkey,
                expires_at_unix:Math.floor(Date.now()/1000)+60,nonce:'a'.repeat(32),side:'buy',market_id:'aic-usd-v1',
                execution_policy:'current_reserves_with_min_output',input_units:'100000000',min_output_units:'199000000',
                quoted_output_units:'200000000',quoted_fee_units:'500000',max_fee_bps:50,price_impact_bps:1})})
            }
            default:throw Error('Unexpected action '+op)
          }
        }
      }
    },{first,second,language,dark})
    const click=selector=>page.locator(selector).tap()
    const option=(cn,en)=>page.locator('#form').getByRole('button',{name:zh?cn:en,exact:true}).tap()
    const choose=pub=>page.locator('#form .walletRow[aria-label*="'+pub+'"]').tap()
    const layout=async name=>{
      assert.ok(await page.locator('#appSheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
        el.getBoundingClientRect().bottom<=innerHeight && el.getBoundingClientRect().top>=0))
      if(process.env.SCREEN_DIR)await page.screenshot({path:resolve(process.env.SCREEN_DIR,name+'-'+width+'.png')})
    }
    await page.goto(url)
    await click('[data-tab=bancor]')
    await page.getByText('9 USD',{exact:true}).waitFor()
    await page.fill('#pay','1')
    await click('#preview')
    await page.locator('#quote .stat').first().waitFor()
    await click('#tradeWallet')
    await option('导入私钥','Import private key')
    await option('输入私钥','Enter private key')
    await page.getByText('25 USD',{exact:true}).waitFor()
    assert.equal(await page.inputValue('#pay'),'')
    assert.equal(await page.locator('#quote .stat').count(),0)
    await click('#tradeWallet')
    await layout('wallets')
    await choose(first)
    await page.getByText('9 USD',{exact:true}).waitFor()
    await click('#tradeWallet')
    await choose(second)
    await page.fill('#pay','1')
    await click('#preview')
    await click('#preview')
    await page.locator('#form .key').waitFor()
    assert.equal(await page.innerText('#form .key'),'PUB_K1_'+second)
    await layout('review')
    await click('#close')
    await click('[data-tab=assets]')
    await click('#manage')
    await layout('manage')
    await option('验证身份并查看私钥','Verify identity to view private key')
    await page.waitForSelector('#appSheet',{state:'hidden'})
    assert.equal(await page.evaluate(()=>window.ops.find(c=>c.op==='walletBackup').data.owner),second)
    assert.equal(await page.evaluate(()=>window.ops.some(c=>c.op==='walletRebind')),false)
    await click('#rebind')
    await layout('relink')
    await choose(second)
    await page.locator('#error').getByText('Cancelled').waitFor()
    assert.ok((await page.innerText('#boundAccount')).endsWith(first.slice(-5)))
    await page.evaluate(()=>window.approve=true)
    await choose(second)
    await page.waitForFunction(pub=>document.querySelector('#boundAccount').textContent.endsWith(pub.slice(-5)),second)
    await click('#accounts')
    await page.locator('#form input').fill(watch)
    await option('仅查看余额与流水','View balance and activity only')
    await click('#rebind')
    assert.equal(await page.locator('#form .walletRow').count(),0)
    await click('#close')
    await click('[data-tab=bancor]')
    await click('#tradeWallet')
    assert.equal(await page.locator('#form .walletRow').count(),2)
    assert.equal(await page.locator('#form .walletRow[aria-label*="'+watch+'"]').count(),0)
    await choose(first)
    assert.ok(await page.evaluate(()=>!window.ops.some(c=>['walletAuthorize','confirmTrade','bind','start','stop'].includes(c.op))))
    assert.deepEqual(errors,[])
    console.log(width,language,'local import, trading wallet switch, quote reset, relink, cancellation, read-only separation OK')
    await page.close()
  }
}finally{await browser.close()}
