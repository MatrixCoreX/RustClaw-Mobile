import test from 'node:test'
import assert from 'node:assert/strict'
import {setLanguage} from '../web/i18n.mjs'
import {accountFunds,marketReserves,paymentState,poolRule} from '../web/funds.mjs'

const pub='owner', owner=pub
const account={address:pub,aic_balance_units:'132352941168',usd_balance_units:'0'}
const funds=accountFunds(account,pub)
const input={pub,owner,funds,side:'sell'}
test('switching side uses the input currency, never reserves or the other balance',()=>{
  const sell=paymentState(input)
  assert.equal(sell.display,'1323.52941168 AIC')
  assert.equal(sell.max,'1323.52941168')
  assert.equal(paymentState({...input,value:sell.max}).canTrade,true)
  const buy=paymentState({...input,side:'buy',value:'1'})
  assert.equal(buy.display,'0 USD')
  assert.equal(buy.max,'')
  assert.equal(buy.canTrade,false)
  assert.match(buy.hint,/暂无可用 USD/)
  const updated=accountFunds({...account,usd_balance_units:'10000001'},pub)
  assert.equal(paymentState({...input,side:'buy',funds:updated}).max,'0.10000001')
})
test('an excess of one atomic unit is rejected, including above the JS integer limit',()=>{
  const large=accountFunds({...account,aic_balance_units:'9223372036854775806'},pub)
  const args={...input,funds:large}
  assert.equal(paymentState(args).max,'92233720368.54775806')
  assert.equal(paymentState({...args,value:'92233720368.54775806'}).canTrade,true)
  const excess=paymentState({...args,value:'92233720368.54775807'})
  assert.equal(excess.canTrade,false)
  assert.match(excess.hint,/不足/)
})
test('missing, failed and wrong account reads never look like a spendable zero',()=>{
  for(const f of [{pub:''},{funds:null},{pub:'different'},{error:'timeout'}]){
    const s=paymentState({...input,value:'1',...f})
    assert.equal(s.display,'—')
    assert.equal(s.canTrade,false)
    assert.equal(s.max,'')
  }
  assert.throws(()=>accountFunds(account,'different'))
  for(const n of [null,'-1',1,'1.25','9223372036854775808']){
    assert.throws(()=>accountFunds({...account,aic_balance_units:n},pub))
  }
})
test('read-only account cannot fill or spend, funds must be rechecked before trade',()=>{
  const watch=paymentState({...input,owner:'other',value:'1'})
  assert.equal(watch.display,'1323.52941168 AIC')
  assert.equal(watch.max,'')
  assert.equal(watch.canTrade,false)
  assert.match(watch.hint,/只读/)
  const value='1000'
  assert.equal(paymentState({...input,value}).canTrade,true)
  const updated=accountFunds({...account,aic_balance_units:'100000000'},pub)
  assert.equal(paymentState({...input,value,funds:updated}).canTrade,false)
})

test('market reserves and the funding account remain separate from wallet funds',()=>{
  const market={aic_reserve:'50000000.00000000',usd_reserve:'1000.00000000',
    activation_fund:{usd_balance:'500.00000000'}}
  assert.deepEqual(marketReserves(market),{aic:'50,000,000 AIC',usd:'1,000 USD',funding:'500 USD'})
  assert.equal(paymentState({...input,side:'buy',market}).display,'0 USD')
  assert.equal(paymentState({...input,side:'sell',market}).display,'1323.52941168 AIC')
})
test('reserve display preserves precision and distinguishes zero from missing data',()=>{
  const market={aic_reserve:'92233720368.54775807',usd_reserve:'0.00000001'}
  assert.deepEqual(marketReserves(market),{aic:'92,233,720,368.54775807 AIC',usd:'0.00000001 USD',funding:'暂不可用'})
  for(const bad of [null,undefined,1,'','NaN','-1','1.000000001','1e9']){
    assert.equal(marketReserves({...market,activation_fund:{usd_balance:bad}}).funding,'暂不可用')
  }
  assert.equal(marketReserves({activation_fund:{usd_balance:'0.00000000'}}).funding,'0 USD')
})

test('pool guide follows the live interval and the threshold relative to the target',()=>{
  const market={activation_fund_liquidity:{enabled:true,strategy:'dynamic_balance_v1',interval_seconds:900,
    target_bancor_share_percentage:'42.5',deadband_percentage:'0.75'}}
  assert.match(poolRule(market),/15 分钟.*42\.5%.*目标金额的 0\.75%/)
  try{
    setLanguage('en')
    assert.match(poolRule(market),/15 min.*42\.5%.*0\.75% of the target amount/)
    assert.match(poolRule({...market,status:'disabled'}),/off/)
  }finally{setLanguage('zh')}
})

test('pool guide handles fixed, disabled and missing policies without inventing thresholds',()=>{
  const describe=rule=>poolRule({activation_fund_liquidity:rule})
  assert.match(describe({enabled:false}),/未开启/)
  const fixed={enabled:true,strategy:'fixed_v1',interval_seconds:30,percentage:'0.5'}
  assert.match(describe(fixed),/30 秒.*余额的 0\.5%/)
  for(const p of [null,{}, {...fixed,strategy:'unknown'},{...fixed,percentage:'101'},
    {...fixed,interval_seconds:0},{...fixed,strategy:'dynamic_balance_v1',target_bancor_share_percentage:'50'}])
    assert.match(describe(p),/刷新行情/)
})
