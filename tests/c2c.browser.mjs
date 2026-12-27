import {generateWallet, signListing, signMessage} from './wallet-fixture.mjs'
// Execute the shipped assets with isolated wallets. No device identity, live funds or real contacts.
import assert from 'node:assert/strict'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {units} from '../web/wallet.mjs'
import {verifyListing} from '../web/c2c.mjs'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright')
const url=pathToFileURL(resolve(process.argv[2] || 'out/assets','index.html')).href
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'})
try{
  for(const [width,height,language,dark] of [[320,600,'zh',true],[393,800,'en',false],[412,848,'zh',true]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:true})
    const errors=[],calls=[],self=generateWallet(),other=generateWallet(),posts=new Map()
    const buyer=signListing('publish',{owner:other.pub,side:'buy',asset:'USD',fiat:'USD',method:'telegram',contact:'@example',
      country:'US',province:'New York',city:'New York',district:'',quantity:units('2'),price:units('1')},other.secret)
    posts.set(JSON.parse(buyer.payload).id,buyer)
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(4000)
    const pulse={active:false,bound:true,count:0}
    const presets=['https://a.example.org','https://b.example.org']
    let area={status:'denied'},watchOnly=false,hasWallet=true,remaining='3'
    const handle=async(op,p)=>{
      calls.push(op)
      switch(op){
        case 'init':return {hasWallet,watchOnly,owner:self.pub,address:self.pub,language,languageMode:language,settings:{},nodes:{presets,selected:presets[0]},name:'Mobile',pulse}
        case 'pulse':return pulse
        case 'deviceKey':return ''
        case 'balance':return {account:{address:self.pub,aic_balance:'5',usd_balance:'4',aic_balance_units:units('5'),usd_balance_units:units('4')},activity:{transactions:[]}}
        case 'walletAuthorize':{
          assert.ok(!('secret' in p))
          assert.equal(JSON.parse(p.payload).owner,self.pub)
          return {signature:signMessage(p.payload,self.secret)}
        }
        case 'meetupArea':
          assert.deepEqual(p,{})
          if(area.delay)await new Promise(resolve=>setTimeout(resolve,area.delay))
          return area
        case 'copyContact':return true
        case 'c2cList':
          assert.equal(p.asset,'USD')
          assert.ok(!('side' in p))
          return {items:[...posts.values()].reverse().map(item=>JSON.parse(item.payload)).filter(item=>
          Object.entries(p).every(([key,val])=>['province','city','district'].includes(key)?item[key].includes(val):item[key]===val)),next:null}
        case 'c2cSellable':
          assert.ok(!watchOnly && hasWallet)
          assert.deepEqual(p,{owner:self.pub})
          return {owner:self.pub,USD:{available_units:remaining==='0'?'0':units(remaining),listed_units:units('2')},
            AIC:{available_units:'0',listed_units:'0'}}
        case 'c2cDetail':return posts.get(p.id)
        case 'c2cPublish':{
          const item=verifyListing(JSON.parse(p.payload),p)
          assert.equal(item.owner,self.pub)
          assert.equal(item.asset,'USD')
          assert.equal(item.country,'CN')
          assert.equal(item.city,'杭州市')
          posts.set(item.id,p)
          assert.equal(item.expires,item.at+259200)
          return {status:'published',id:item.id,expires:item.expires}
        }
        case 'c2cWithdraw':{
          const item=JSON.parse(p.payload)
          assert.equal(item.action,'nni_c2c_withdraw')
          assert.equal(item.owner,self.pub)
          assert.ok(posts.delete(item.id))
          return {status:'withdrawn',id:item.id}
        }
        case 'transfer':{
          assert.equal(p.to_asset_owner_pubkey,other.pub)
          assert.equal(p.from_asset_owner_pubkey,self.pub)
          assert.equal(p.asset,'USD')
          assert.equal(p.amount,'2')
          assert.equal(p.memo,'')
          const intent={schema_version:2,server_identity:'nni-server-v1',action:'nni_asset_transfer',authorization_mode:'asset_owner',
            task_id:'test',transfer_id:'demo',expires_at_unix:Math.floor(Date.now()/1000)+60,nonce:'1'.repeat(32),
            from_asset_owner_pubkey:self.pub,to_asset_owner_pubkey:other.pub,asset:p.asset,amount_units:units('2'),memo:''}
          return {task_id:'test',transfer_id:'demo',signing_payload:JSON.stringify(intent)}
        }
        default: throw Error('Unexpected bridge call '+op)
      }
    }
    await page.exposeFunction('fixture',async(op,raw)=>{
      try{return JSON.stringify({value:await handle(op,JSON.parse(raw))})}
      catch(e){errors.push(e.message);return JSON.stringify({error:e.message})}
    })
    await page.addInitScript(dark=>{
      window.Host={cancelMeetupArea(){window.cancelled=true},appearance(){return JSON.stringify({palette:dark?'console':'classic',mode:dark?'dark':'light',dark})},
        localMediaHost(){return ""},protect(){},needsAlerts(){return false},mediaReady(){},
        request(id,op,raw){window.fixture(op,raw).then(result=>window.receive(id,result))}}
    },dark)
    const snap=async kind=>{
      assert.deepEqual(errors,[])
      assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('header,section:not([hidden]),dialog[open]')]
        .filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.id||n.tagName)),[])
      if(process.env.SCREEN_DIR)await page.screenshot({animations:'disabled',path:resolve(process.env.SCREEN_DIR,'c2c-'+kind+'-'+width+'.png')})
    }
    const tap=sel=>page.locator(sel).click()
    const primary=()=>tap('#form > button:not(.soft)')
    await page.goto(url)
    await tap('[data-tab=assets]')
    const title=language==='zh'?'C2C 交易':'C2C Trading'
    assert.equal(await page.innerText('#openC2c b'),title)
    await snap('entry')
    await tap('#transfer')
    const draft=page.locator('#form input').first()
    await draft.fill('temporary')
    await page.tap('#transferAsset')
    assert.equal(await page.innerText('#choiceTitle'),language==='zh'?'转出资产':'Asset to send')
    await page.evaluate(()=>window.handleBack())
    assert.equal(await draft.inputValue(),'temporary')
    assert.equal(await page.inputValue('#transferAsset'),'AIC')
    await tap('#transferAsset')
    await page.getByRole('listbox').getByRole('option',{name:'USD',exact:true}).click()
    assert.equal(await page.inputValue('#transferAsset'),'USD')
    await tap('#close')
    await tap('#openC2c')
    assert.equal(await page.innerText('#title'),title)
    assert.equal(await page.getAttribute('[data-tab=assets]','aria-current'),'page')
    await page.tap('#c2cFiatFilter')
    assert.equal(await page.locator('.choiceSheet [aria-selected=true]').count(),1)
    await snap('currency')
    await page.mouse.click(16,15)
    assert.equal(await page.inputValue('#c2cFiatFilter'),'')
    await tap('#c2cRegion')
    await tap('#filter-country')
    await snap('countries')
    await page.fill('.choiceSearch input','zzzzzzz')
    assert.ok(await page.isVisible('.choiceEmpty'))
    await page.fill('.choiceSearch input','HK')
    assert.equal(await page.locator('.choiceRow:visible').count(),1)
    await tap('.choiceRow:visible')
    assert.equal(await page.inputValue('#filter-country'),'HK')
    await tap('#filter-country')
    await page.keyboard.press('Escape')
    assert.equal(await page.inputValue('#filter-country'),'HK')
    await tap('#filter-country')
    await tap('.choiceRow:first-child')
    assert.ok(await page.isDisabled('#filter-city'))
    assert.ok(!calls.includes('meetupArea'))
    await tap('#filter-locate')
    await page.waitForFunction(()=>document.querySelector('#filter-locate').disabled===false)
    assert.equal(await page.inputValue('#filter-country'),'')
    assert.match(await page.textContent('#form .areaHint'),/未授权|denied/)
    area={status:'ok',country:'CN',province:'浙江省',city:'杭州',county:'西湖区'}
    await tap('#filter-locate')
    await page.waitForFunction(()=>document.querySelector('#c2cLocation').textContent.includes('杭州')&&!document.querySelector('dialog').open)
    await tap('#c2cRegion')
    await page.waitForFunction(()=>document.querySelector('#filter-city').value==='杭州')
    assert.equal(await page.inputValue('#filter-country'),'CN')
    assert.equal(await page.inputValue('#filter-province'),'浙江省')
    assert.equal(await page.inputValue('#filter-district'),'')
    await snap('location')
    await tap('#filter-all')
    assert.match(await page.textContent('#c2cLocation'),/全部地区|All areas/)
    await tap('#c2cRegion')
    await tap('#filter-find')
    await page.fill('#filter-search','HK')
    await tap('#filter-suggest button:first-child')
    assert.equal(await page.inputValue('#filter-country'),'HK')
    await page.fill('#filter-district','湾仔')
    await tap('#filter-suggest button:first-child')
    assert.equal(await page.inputValue('#filter-city'),'香港')
    await page.selectOption('#filter-country','US')
    await page.fill('#filter-city','San Franc')
    await tap('#filter-suggest button:first-child')
    assert.equal(await page.inputValue('#filter-province'),'California')
    await page.selectOption('#filter-country','CN')
    await page.fill('#filter-province','浙')
    await tap('#filter-suggest button:first-child')
    await page.fill('#filter-city','杭')
    await tap('#filter-suggest button:first-child')
    assert.equal(await page.inputValue('#filter-city'),'杭州市')
    await page.fill('#filter-district','西')
    await snap('suggestions')
    await page.locator('#filter-suggest button').filter({hasText:'西湖区'}).click()
    assert.equal(await page.inputValue('#filter-district'),'西湖区')
    await tap('#filter-locate')
    await page.waitForSelector('dialog[open]',{state:'hidden'})
    await tap('#c2cNew')
    assert.equal(await page.inputValue('#post-country'),'CN')
    assert.equal(await page.inputValue('#post-city'),'杭州')
    assert.deepEqual(await page.locator('#c2cMethod option').evaluateAll(o=>o.map(x=>x.value)),['wechat','telegram','phone'])
    area={status:'ok',country:'US',city:'Boston',province:'Massachusetts',delay:500}
    await tap('#post-locate')
    await page.fill('#post-city','宁波')
    await page.waitForFunction(()=>window.cancelled && !document.querySelector('#post-locate').disabled)
    assert.equal(await page.inputValue('#post-city'),'宁波')
    area={status:'ok',country:'CN',province:'浙江省',city:'杭州'}
    await tap('#post-locate')
    await page.waitForFunction(()=>document.querySelector('#post-city').value==='杭州')
    assert.ok((await page.textContent('#c2cFunds')).includes('3 USD'))
    assert.ok((await page.textContent('#c2cListed')).includes('2 USD'))
    await page.fill('#c2cQty','3.00000001')
    assert.ok(await page.isDisabled('#c2cReview'))
    await page.fill('#c2cQty','3')
    assert.ok(await page.isEnabled('#c2cReview'))
    assert.equal(await page.locator('#c2cAsset, #c2cAssetFilter').count(),0)
    assert.doesNotMatch(await page.innerText('#c2c'),/AIC/)
    remaining='0'
    await tap('#c2cReload')
    await page.waitForFunction(()=>document.querySelector('#c2cFunds').textContent.includes('0 USD'))
    assert.ok(await page.isDisabled('#c2cReview'))
    await snap('zero')
    const reads=calls.filter(s=>s==='c2cSellable').length
    await tap('[data-offer=buy]')
    assert.ok(await page.isEnabled('#c2cReview'))
    assert.ok(await page.isHidden('#c2cCapacity'))
    assert.equal(calls.filter(s=>s==='c2cSellable').length,reads)
    assert.doesNotMatch(await page.innerText('#c2c'),/AIC/)
    assert.match(await page.innerText('#c2c'),/USD/)
    remaining='3'
    await tap('[data-offer=sell]')
    await tap('#post-country')
    await tap('.choiceSheet[open] .choiceClose')
    assert.equal(await page.locator('.choiceSheet[open]').count(),0)
    assert.ok(await page.isVisible('#post-city'))
    assert.equal(await page.inputValue('#post-city'),'杭州')
    await tap('#c2cFiat')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal(await page.inputValue('#c2cFiat'),'CNY')
    await page.fill('#c2cQty','1.25')
    await page.fill('#c2cPrice','7.12')
    assert.equal(await page.textContent('#c2cTotal'),'8.90 CNY')
    await snap('editor')
    await page.fill('#post-province','浙江省')
    await page.fill('#post-district','西湖')
    await tap('#post-suggest button:first-child')
    assert.equal(await page.inputValue('#post-district'),'西湖区')
    await tap('#c2cMethod')
    await tap('.choiceRow:last-child')
    assert.equal(await page.inputValue('#c2cMethod'),'phone')
    await tap('#c2cMethod')
    await tap('.choiceRow:first-child')
    await page.fill('#c2cContact','member_demo')
    remaining='0'
    await tap('#c2cReview')
    await page.waitForFunction(()=>document.querySelector('#c2cFunds').textContent.includes('0 USD'))
    assert.ok(await page.isDisabled('#c2cReview'))
    assert.ok(!calls.includes('walletAuthorize'))
    assert.ok(!calls.includes('c2cPublish'))
    remaining='3'
    await tap('#c2cReload')
    await tap('#c2cReview')
    await primary()
    assert.ok(!calls.includes('walletAuthorize'))
    await page.check('.c2cConsent input')
    assert.match(await page.innerText('#form'),/3 天（72 小时）|3 days .72 hours./)
    await snap('review')
    await primary()
    await page.waitForSelector('#c2cItems article')
    assert.ok(!calls.includes('transfer'))
    assert.ok(!(await page.textContent('#c2cItems')).includes('member_demo'))
    await tap('[data-list=all]')
    await page.waitForSelector('#c2cItems article')
    await tap('#c2cRegion')
    await tap('#filter-all')
    await page.waitForSelector('#c2cItems article:nth-child(2)')
    assert.equal(await page.locator('[data-list=buy],[data-list=sell]').count(),0)
    const tags=await page.locator('.c2cSide').evaluateAll(nodes=>nodes.map(el=>[el.dataset.side,el.textContent,getComputedStyle(el).backgroundColor]))
    assert.deepEqual(tags.map(row=>row[0]),['sell','buy'])
    assert.deepEqual(tags.map(row=>row[1]),language==='zh'?['出售','求购']:['For sale','Wanted'])
    assert.notEqual(tags[0][2],tags[1][2])
    await snap('board')
    await tap('#c2cItems article:first-child button')
    await page.waitForSelector('dialog[open]')
    assert.ok((await page.textContent('#form')).includes('member_demo'))
    await tap('#form button.soft')
    await primary()
    await page.waitForSelector('#c2cStatus:not([hidden])')
    assert.ok(!calls.includes('transfer'))
    assert.equal(posts.size,1)
    await tap('[data-list=all]')
    await tap('#c2cItems button')
    await page.waitForSelector('dialog[open]')
    await snap('buyer')
    await primary()
    await primary()
    assert.ok(!calls.includes('transfer'))
    await page.check('.c2cConsent input')
    await primary()
    await page.waitForFunction(()=>/确认转账|Confirm transfer/.test(document.querySelector('#heading').textContent))
    assert.equal(calls.filter(op=>op==='transfer').length,1)
    assert.ok(!calls.includes('confirmTransfer'))
    await tap('#close')
    await page.evaluate(()=>window.handleBack())
    assert.ok(await page.isVisible('#assets'))
    assert.deepEqual(errors,[])
    const previousCalls=calls.length
    for(const flags of [[true,true],[false,false]]){
      ;[watchOnly,hasWallet]=flags
      await page.reload()
      await tap('[data-tab=assets]')
      await tap('#openC2c')
      await page.waitForSelector('.c2cSide[data-side=buy]')
      await page.waitForSelector('#c2cItems article')
      assert.ok(await page.isDisabled('#c2cNew'))
      assert.ok(await page.isVisible('#c2cReadOnly'))
      assert.equal(await page.getAttribute('[data-list=all]','aria-pressed'),'true')
    }
    assert.equal(calls.slice(previousCalls).some(op=>['walletAuthorize','c2cPublish','c2cSellable'].includes(op)),false)
    assert.deepEqual(errors,[])
    await page.close()
    console.log('C2C listing, filters, ownership, consent and manual payment review passed',width,language)
  }
}finally{await browser.close()}
