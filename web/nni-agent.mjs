import {nniPlan} from './nni-plan.mjs'
import {nniAnswer} from './nni-answers.mjs'
import {t} from './i18n.mjs'

const allowed=['rewards','network','supply','devices','policy','status','balance','activity','myTrades','trades','market','candles','quote','apr','guide','controls','help']
const periods=['all','today','yesterday','before','day','week','month','year','calendarWeek','calendarMonth']
const intervals=[60,300,900,3600,14400,86400,604800,31536000]
const tool={
  type:'function',function:{
    name:'query_nni',
    description:'Read live NNI data. rewards = my device mining grants, network = total distributed to all miners, supply = issued AIC including initial supply. For ambiguous total produced use both network and supply. devices = network counts, policy = weights and halving, status = this heartbeat, balance = linked account, activity = account flows, myTrades vs public trades. market = pool, price and fees. candles = OHLCV, quote = preview only, apr = yield from device cost. controls only explains how. Never execute mutations.',
    parameters:{type:'object',required:['actions'],properties:{
      actions:{type:'array',items:{type:'string',enum:allowed}},
      period:{type:'string',enum:periods,description:'Default all. day = rolling 24 hours. week/month/year = rolling 7/30/365 days. before = two days ago.'},
      detail:{type:'boolean',description:'Whether the user wants itemized records.'},
      limit:{type:'integer',description:'Requested number of records.'},
      interval:{type:'integer',enum:intervals,description:'Candle width in seconds.'},
      cost_usd:{type:'number',description:'Only an explicit device price in USD for APR.'},
      pay_amount:{type:'string',description:'Positive amount the user plans to pay, as a decimal.'},
      pay_asset:{type:'string',enum:['AIC','USD']}
    }}
  }
}
const bounded=(value,cap,defaultValue)=>Number.isSafeInteger(value)&&value>0?Math.min(cap,value):defaultValue
export function verifiedPlan(q,hint){
  if(!Array.isArray(q?.actions)||!q.actions.length||q.actions.some(k=>!allowed.includes(k)))throw Error(t('无法核对查询类型，请换一种问法。','Unrecognized query. Please rephrase.'))
  const actions=new Set(q.actions)
  if(hint?.actions.includes('supply')&&hint.actions.includes('network')){
    actions.add('supply')
    actions.add('network')
  }
  const period=hint?.period&&hint.period!=='all'?hint.period:periods.includes(q.period)?q.period:'all'
  const quote=/^\d{1,11}(\.\d{1,8})?$/.test(q.pay_amount)&&['AIC','USD'].includes(q.pay_asset)?
    {side:q.pay_asset==='USD'?'buy':'sell',input_amount:String(q.pay_amount),slippage_bps:50}:null
  return {actions:[...actions],period,detail:q.detail===true||!!hint?.detail,limit:bounded(q.limit,20,hint?.limit||5),
    quote:hint?.quote||quote,cost:hint?.cost??(q.cost_usd>0&&Number.isFinite(q.cost_usd)?q.cost_usd:0),
    candles:hint?.candles||{interval:intervals.includes(q.interval)?q.interval:3600,count:bounded(q.limit,300,24)}}
}

// Results are reduced to amounts, timestamps and status before synthesis.
// Only the immediately relevant NNI question is carried into a follow-up.
export async function agentTurn({content,previous,state,prior,request,stage}){
  const hint=nniPlan(content,previous?.plan)
  if(hint?.actions.includes('privacy'))throw Error(t('请勿向模型发送私钥或助记词。','Do not send private keys or recovery phrases to a model.'))
  const question={role:'user',content}
  const recent=previous&&(hint||/^(那|再|这个|这些|它|那笔|what about|and how|why is that)/i.test(content))?[{role:'user',content:previous.question}]:[]
  const messages=prior.slice(-17).concat(recent,question)
  let plans=[]
  if(state.settings.relay){
    const result=await request('chat',{messages,tool})
    if(result?.queries?.length){
      plans=result.queries.map(q=>verifiedPlan(q,result.queries.length===1?hint:null))
    }else if(!hint || hint.actions[0]==='help')return {answer:result}
  }else if(!hint){
    return {answer:await request('chat',{messages})}
  }
  // Plain-text compatible custom providers and models declining a tool still
  // get an evidence-backed synthesis turn for recognizable NNI questions.
  if(!plans.length)plans=[hint]
  if(hint?.actions.includes('controls'))plans=[hint]
  const calls=new Map()
  const cached=(op,args)=>{
    const key=JSON.stringify([op,args])
    if(!calls.has(key))calls.set(key,request(op,args))
    return calls.get(key)
  }
  stage('reading')
  const facts=[]
  for(const plan of plans){
    const result=await nniAnswer(plan,state,cached)
    if(!facts.includes(result))facts.push(result)
  }
  stage('writing')
  const observations=facts.join('\n\n').slice(0,15000)
  const answer=await request('chat',{messages:recent.concat(question),observations})
  return {answer,context:{question:content,plan:plans[0]},observations}
}
