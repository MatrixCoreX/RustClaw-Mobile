import test from 'node:test'
import assert from 'node:assert/strict'
import {generateWallet} from '../web/wallet.mjs'
import {setLanguage} from '../web/i18n.mjs'
import {assetLabel,fiatLabel,regionNames,priceQuote,draft,total,placeFields,signListing,verifyListing,transferDraft} from '../web/c2c.mjs'

const seller=generateWallet(),buyer=generateWallet()
const funds={pub:seller.pub,AIC:'10000000000',USD:'5500000000'}
const input={side:'sell',asset:'AIC',fiat:'CNY',value:'1.25',unitPrice:'7.125',country:'CN',
  province:'浙江省',city:'杭州',district:'上城',method:'email',contact:'member@example.org'}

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
    {method:'phone',contact:'ABCD'},{method:'other'},{method:'__proto__'}])
    assert.throws(()=>draft({...input,...overrides},seller.pub,funds))
  assert.throws(()=>draft(input,buyer.pub,funds))
  for(const [method,contact] of [['phone','+1 202 555 0100'],['wechat','sample_xyz'],['telegram','@example'],['email','member@example.org']]){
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
