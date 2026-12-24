import test from 'node:test'
import assert from 'node:assert/strict'
import {generateWallet} from '../web/wallet.mjs'
import {setLanguage} from '../web/i18n.mjs'
import {areaSuggestion,methods,assetLabel,fiatLabel,regionNames,priceQuote,draft,total,placeFields,signListing,verifyListing,transferDraft} from '../web/c2c.mjs'

const seller=generateWallet(),buyer=generateWallet()
const funds={pub:seller.pub,AIC:'10000000000',USD:'5500000000'}
const input={side:'sell',asset:'AIC',fiat:'CNY',value:'1.25',unitPrice:'7.125',country:'CN',
  province:'浙江省',city:'杭州',district:'上城',method:'wechat',contact:'member_demo'}

test('in-person quotes use exact decimal rounding and distinguish account USD from cash',()=>{
  for(const asset of ['AIC','USD'])for(const fiat of ['USD','CNY'])for(const side of ['sell','buy']){
    const p=draft({...input,asset,fiat,side},seller.pub,funds)
    assert.equal(total(p.quantity,p.price),'8.91')
  }
  assert.equal(priceQuote('1','1.005').sum,'1.01')
  assert.equal(priceQuote('0.00000001','500000').sum,'0.01')
  assert.equal(priceQuote('92233720368.54775807','1').sum,'92233720368.55')
  for(const value of ['-1','1e2','0','NaN','1.123456789','0.001'])assert.throws(()=>priceQuote(value,'1'))
  assert.throws(()=>priceQuote('92233720368','92233720368'))
  assert.notEqual(assetLabel('USD'),fiatLabel('USD'))
  assert.equal(regionNames().get('CN'),'中国')
  try{
    setLanguage('en')
    assert.equal(regionNames().get('US'),'United States')
    assert.notEqual(assetLabel('USD'),fiatLabel('USD'))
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
  assert.throws(()=>verifyListing(p,signed,p.at+86400))
  assert.throws(()=>signListing('publish',data,buyer.secret))
  assert.throws(()=>signListing('transfer',data,seller.secret))
  const removed=signListing('withdraw',p,seller.secret)
  assert.equal(JSON.parse(removed.payload).id,p.id)
  assert.equal(removed.payload.includes(p.contact),false)
  assert.throws(()=>verifyListing(p,removed))
  assert.throws(()=>transferDraft(p,buyer.pub,seller.pub))
  assert.throws(()=>transferDraft(p,seller.pub,seller.pub))
  assert.deepEqual(transferDraft(p,seller.pub,buyer.pub),{type:'transfer',pub:seller.pub,to:buyer.pub,asset:'AIC',value:'1.25',memo:''})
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
