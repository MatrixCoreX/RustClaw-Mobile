import {generateWallet, signListing} from './wallet-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setLanguage} from '../web/i18n.mjs'
import {sellCapacity, sellLimit, areaSuggestion, methods, assetLabel, fiatLabel, regionNames, priceQuote, draft, total, placeFields, verifyListing, transferDraft} from '../web/c2c.mjs'

const seller=generateWallet(),buyer=generateWallet()
const funds={pub:seller.pub,available:'5500000000'}
const input={side:'sell',asset:'USD',fiat:'CNY',value:'1.25',unitPrice:'7.125',country:'CN',
  province:'浙江省',city:'杭州',district:'上城',method:'wechat',contact:'member_demo'}

test('in-person quotes use exact decimal rounding and distinguish account USD from cash',()=>{
  for(const fiat of ['USD','CNY'])for(const side of ['sell','buy']){
    const p=draft({...input,fiat,side},seller.pub,funds)
    assert.equal(total(p.quantity,p.price),'8.91')
  }
  assert.equal(priceQuote('1','1.005').sum,'1.01')
  assert.equal(priceQuote('0.00000001','500000').sum,'0.01')
  assert.equal(priceQuote('92233720368.54775807','1').sum,'92233720368.55')
  for(const value of ['-1','1e2','0','NaN','1.123456789','0.001'])assert.throws(()=>priceQuote(value,'1'))
  assert.throws(()=>priceQuote('92233720368','92233720368'))
  assert.notEqual(assetLabel(),fiatLabel('USD'))
  assert.equal(regionNames().get('CN'),'中国')
  try{
    setLanguage('en')
    assert.equal(regionNames().get('US'),'United States')
    assert.notEqual(assetLabel(),fiatLabel('USD'))
  }finally{setLanguage('zh')}
})

test('country before city, bounded public contacts, amounts and local funds',()=>{
  assert.equal(regionNames().size,249)
  assert.equal(placeFields({country:'US',city:'New York'}).province,'')
  assert.throws(()=>placeFields({country:'',city:'London'},true))
  for(const overrides of [{country:'XX'},{country:''},{city:''},{district:'a\u202Eb'},{price:'0',unitPrice:'0'},
    {value:'100.00000001'},{side:'settle'},{asset:'CNY'},{fiat:'AIC'},{contact:'javascript:alert(1)'},
    {method:'phone',contact:'ABCD'},{method:'email',contact:'test@example.org'},{method:'telegram',contact:'test@example.org'},{method:'other'},{method:'__proto__'}])
    assert.throws(()=>draft({...input,...overrides},seller.pub,funds))
  assert.throws(()=>draft(input,buyer.pub,funds))
  for(const [method,contact] of [['phone','+1 202 555 0100'],['wechat','sample_xyz'],['telegram','@example']]){
    assert.equal(draft({...input,method,contact,side:'buy'},buyer.pub).contact,contact)
  }
})

test('owner signature binds action, geography, price and public contact. No transfer by listing',()=>{
  const data=draft(input,seller.pub,funds)
  const signed=signListing('publish',data,seller.secret)
  const p=JSON.parse(signed.payload)
  assert.equal(p.action,'nni_c2c_publish')
  assert.equal(verifyListing(p,signed).owner,seller.pub)
  assert.throws(()=>verifyListing({...p,fiat:'USD'},signed))
  assert.throws(()=>verifyListing(p,{...signed,payload:signed.payload.replace('member','stranger')}))
  assert.equal(p.expires,p.at+259200)
  assert.equal(verifyListing(p,signed,p.at+86400).expires,p.expires)
  assert.equal(verifyListing(p,signed,p.expires-1).owner,seller.pub)
  assert.throws(()=>verifyListing(p,signed,p.expires))
  assert.throws(()=>verifyListing({...p,expires:p.at+86400},signed))
  assert.throws(()=>verifyListing({...p,expires:p.expires+1},signed))
  assert.throws(()=>signListing('publish',data,buyer.secret))
  assert.throws(()=>signListing('transfer',data,seller.secret))
  const removed=signListing('withdraw',p,seller.secret)
  assert.equal(JSON.parse(removed.payload).id,p.id)
  assert.equal(removed.payload.includes(p.contact),false)
  assert.throws(()=>verifyListing(p,removed))
  assert.throws(()=>transferDraft(p,buyer.pub,seller.pub))
  assert.throws(()=>transferDraft(p,seller.pub,seller.pub))
  assert.deepEqual(transferDraft(p,seller.pub,buyer.pub),{type:'transfer',pub:seller.pub,to:buyer.pub,asset:'USD',value:'1.25',memo:''})
  const want={...p,side:'buy',owner:buyer.pub}
  assert.throws(()=>transferDraft(want,buyer.pub,seller.pub))
  assert.throws(()=>transferDraft(want,seller.pub,generateWallet().pub))
  assert.equal(transferDraft(want,seller.pub,buyer.pub).to,buyer.pub)
})

test('approximate area is country-first, excludes coordinates, and never fills a street or district',()=>{
  assert.deepEqual(Object.keys(methods()),['wechat','telegram','phone'])
  const a={status:'ok',country:'cn',province:'浙江省',city:'杭州市',county:'西湖区',district:'西湖区',latitude:1,longitude:2,street:'private'}
  assert.deepEqual(areaSuggestion(a),{country:'CN',province:'浙江省',city:'杭州市',district:''})
  assert.equal(areaSuggestion({...a,city:null,province:'上海市'}).city,'上海市')
  assert.equal(areaSuggestion({...a,city:null,county:'宁波市'}).city,'宁波市')
  assert.equal(areaSuggestion({...a,city:null}).city,'')
  assert.equal(areaSuggestion({...a,city:'<tag>'}).city,'')
  assert.equal(areaSuggestion({...a,city:'1.1234'}).city,'')
  assert.equal(areaSuggestion({...a,country:'US',city:'Los Angeles'}).city,'Los Angeles')
  assert.equal(areaSuggestion({...a,country:'XX'}),null)
  for(const status of ['denied','disabled','unsupported','cancelled','timeout'])assert.equal(areaSuggestion({...a,status}),null)
})

test('only approximate foreground location is declared, with no street or coordinate fields in a post',async()=>{
  const {readFile}=await import('node:fs/promises')
  const manifest=await readFile(new URL('../AndroidManifest.xml',import.meta.url),'utf8')
  assert.match(manifest,/ACCESS_COARSE_LOCATION/)
  assert.doesNotMatch(manifest,/ACCESS_(FINE|BACKGROUND)_LOCATION/)
  const data=draft({...input,latitude:1,longitude:2,street:'private',address:'private'},seller.pub,funds)
  const signed=signListing('publish',data,seller.secret)
  assert.doesNotMatch(signed.payload,/latitude|longitude|street|private/)
})

test('both directions reject AIC drafts, signatures, listing details and payment drafts',()=>{
  for(const side of ['sell','buy']){
    const data=draft({...input,side},seller.pub,funds)
    const signed=signListing('publish',data,seller.secret)
    const legacy={...JSON.parse(signed.payload),asset:'AIC'}
    assert.throws(()=>draft({...input,side,asset:'AIC'},seller.pub,funds))
    assert.throws(()=>signListing('publish',legacy,seller.secret))
    assert.throws(()=>verifyListing(legacy,signed))
    assert.throws(()=>transferDraft(legacy,side==='sell'?seller.pub:buyer.pub,side==='sell'?buyer.pub:seller.pub))
  }
})

test('sell capacity uses account USD only, regardless of payment currency',()=>{
  const reply={owner:seller.pub,USD:{available_units:'1',listed_units:'9007199254740992'}}
  const funds=sellCapacity(reply,seller.pub)
  assert.equal(funds.listed,'9007199254740992')
  assert.equal(sellLimit(funds,seller.pub,'0.00000001'),'')
  assert.ok(sellLimit(funds,seller.pub,'0.00000002'))
  assert.ok(sellLimit(funds,buyer.pub,'0.00000001'))
  assert.deepEqual(sellCapacity({...reply,AIC:{available_units:'999',listed_units:'0'}},seller.pub),funds)
  assert.throws(()=>sellCapacity(reply,buyer.pub))
  for(const bad of [null,'-1',1,'0.1','9223372036854775808',undefined])
    assert.throws(()=>sellCapacity({...reply,USD:{available_units:bad,listed_units:'0'}},seller.pub))
  assert.equal(draft({...input,side:'buy'},seller.pub,null).side,'buy')
  assert.throws(()=>draft(input,seller.pub,funds))
  assert.throws(()=>draft(input,seller.pub,null))
})

test('country selector and listing region labels use the requested display names without changing codes',()=>{
  try{
    for(const [language,labels] of [['zh',['中国香港','中国澳门','中国台湾']],['en',['Hong Kong, China','Macao, China','Taiwan, China']]]){
      setLanguage(language)
      const names=regionNames()
      assert.deepEqual(['HK','MO','TW'].map(c=>names.get(c)),labels)
    }
  }finally{setLanguage('zh')}
})

test('pre-upgrade signed contacts retain their original 24-hour expiry',async()=>{
  const {secp256k1}=await import('@noble/curves/secp256k1.js')
  const {bytesToHex,hexToBytes,utf8ToBytes}=await import('@noble/hashes/utils.js')
  const p=JSON.parse(signListing('publish',draft(input,seller.pub,funds),seller.secret).payload)
  delete p.expires
  const payload=JSON.stringify(p)
  const signed={payload,signature:bytesToHex(secp256k1.sign(utf8ToBytes(payload),hexToBytes(seller.secret)))}
  const summary={...p,expires:p.at+86400}
  assert.equal(verifyListing(summary,signed,p.at+86399).expires,summary.expires)
  assert.throws(()=>verifyListing(summary,signed,summary.expires))
  assert.throws(()=>verifyListing({...summary,expires:p.at+259200},signed))
})
