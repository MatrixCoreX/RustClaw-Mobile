import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {nniPlan} from '../web/nni-plan.mjs'
import {nniAnswer} from '../web/nni-answers.mjs'

const state={pulse:{bound:true},owner:'local',address:'watch',nodes:{presets:['one'],selected:'one'}}
const now=Math.floor(new Date(2026,10,2,16,0).getTime()/1000)
const data={
  my_rewards:{total_reward_aic:'66777.08000000',reward_grant_count:120,history_truncated:true,
    records:[{reward_aic:'1.00000001',reward_aic_units:'100000001',awarded_at_unix:now-4},
      {reward_aic:'2.00000002',reward_aic_units:'200000002',awarded_at_unix:now-100},
      {reward_aic:'3',reward_aic_units:'300000000',awarded_at_unix:now-86400}],
    reward_windows:[{key:'week',window_seconds:604800,total_reward_aic:'847.50000000',reward_grant_count:40}]},
  network_stats:{network_rewards:{total_distributed_reward_aic:'25000.01000000',settled_period_count:5,latest_period_end_unix:now-9}},
  supply:{asset_supplies:[{asset:'USD',total_issued:'9'},{asset:'AIC',total_issued:'50025000.01000000'}]},
  bancor_account:{aic_balance:'1.10000000',usd_balance:'3.23000000',trades:[]},
  bancor_market:{marginal_price_usd_per_aic:'0.002',fee_bps:50}
}
const read=(op,p)=>{assert.equal(op,'nniRead');return data[p.action]}
const ask=(q,plan)=>nniAnswer(nniPlan(q,plan),state,read,now)

test('all bilingual shortcuts map to paired read capabilities',()=>{
  const source=readFileSync(new URL('../web/main.mjs',import.meta.url),'utf8')
  const shortcuts=[...source.split('for(const question of [')[1].split(']){')[0].matchAll(/t\('([^']+)','([^']+)'\)/g)]
  assert.ok(shortcuts.length>=12)
  for(const [,zh,en] of shortcuts){
    const a=nniPlan(zh),b=nniPlan(en)
    assert.ok(a&&b,zh)
    assert.deepEqual(a.actions,b.actions,zh)
    assert.equal(a.period,b.period)
  }
})
test('personal ledger, whole network rewards and supply are distinct',async()=>{
  assert.match(await ask('我挖了多少'),/66,777\.08 AIC/)
  const total=await ask('现在产生的总量多少')
  assert.match(total,/25,000\.01 AIC/)
  assert.match(total,/50,025,000\.01 AIC/)
  assert.doesNotMatch(total,/66,777/)
  assert.match(await ask('我的余额'),/1\.1 AIC\n3\.23 USD/)
  assert.match(await ask('How much have I mined?'),/66,777/)
})
test('calendar periods use precise units and incomplete pages cannot claim a total',async()=>{
  const p=nniPlan('我挖了多少')
  assert.match(await ask('那今天呢？',p),/3\.00000003 AIC/)
  assert.match(await ask('昨天呢',p),/无法准确合计/)
  assert.match(await ask('最近7天呢',p),/847\.5 AIC/)
  assert.match(await ask('那全网呢',p),/25,000\.01 AIC/)
  assert.equal(nniPlan('我想写一首诗',p),null)
  assert.equal(nniPlan('明天天气',p),null)
  assert.equal(nniPlan('what are today’s headlines?',p),null)
})
test('account reads require binding, public stats do not, and chat never trades',async()=>{
  const denied=async()=>{throw Error('no requests expected')}
  assert.match(await nniAnswer(nniPlan('我的收益'),{pulse:{bound:false}},denied),/绑定/)
  assert.match(await nniAnswer(nniPlan('全网产量'),{pulse:{bound:false}},read),/25,000/)
  assert.match(await nniAnswer(nniPlan('帮我转账 20 AIC'),state,denied),/只查询/)
  const q=nniPlan('支付 100 USD 能换多少 AIC？')
  const result=await nniAnswer(q,state,(op,p)=>{
    assert.equal(op,'quote');assert.equal(p.side,'buy')
    return {side:'buy',input_units:'10000000000',fee_units:'50000000',output_units:'100000000',min_output_units:'99000000'}
  })
  assert.match(result,/未提交交易/)
  assert.match(result,/预计收到  1 AIC/)
  assert.deepEqual(nniPlan('最近 7 天 AIC 价格走势').candles,{interval:86400,count:7})
  assert.equal(nniPlan('https://example.org/nni'),null)
  assert.equal(nniPlan('我挖了多少比特币'),null)
})
test('APR uses explicit device cost and settled amounts',async()=>{
  assert.match(await ask('NNI 年化是多少'),/成本/)
  assert.match(await ask('手机成本300美元，NNI奖励年化是多少'),/近 7 天.*%/)
})
