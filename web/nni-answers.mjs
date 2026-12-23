import {t,locale} from './i18n.mjs'
import {amount,units} from './wallet.mjs'

const rows=(...values)=>values.filter(Boolean).join('\n')
const unknown=()=>t('暂无数据','Unavailable')
function num(v){
  if(!/^-?\d{1,25}(\.\d{1,18})?$/.test(String(v)))return unknown()
  const [whole,frac]=String(v).split('.')
  const decimals=frac?.replace(/0+$/,'')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(decimals?'.'+decimals:'')
}
const money=(v,asset='AIC')=>v==null?unknown():num(v)+' '+asset
const stamp=ts=>Number.isSafeInteger(ts)&&ts>0?new Date(ts*1000).toLocaleString(locale(),{hour12:false}):unknown()
const bounds=(period,now)=>{
  const end=new Date(now*1000), start=new Date(end)
  if(period==='day')return [now-86400,now,t('过去 24 小时','Last 24 hours')]
  start.setHours(0,0,0,0)
  if(period==='calendarWeek')start.setDate(start.getDate()-(start.getDay()+6)%7)
  if(period==='calendarMonth')start.setDate(1)
  if(period==='yesterday'||period==='before'){
    start.setDate(start.getDate()-(period==='before'?2:1))
    end.setTime(start.getTime())
    end.setDate(end.getDate()+1)
  }
  const label={today:t('今天','Today'),yesterday:t('昨天','Yesterday'),before:t('前天','Two days ago'),
    calendarWeek:t('本周','This week'),calendarMonth:t('本月','This month')}
  return [start.getTime()/1000,end.getTime()/1000,label[period]]
}
const windows={week:7,month:30,year:365}
const windowName=key=>t('近 '+windows[key]+' 天','Last '+windows[key]+' days')
// A device ledger exposes at most 100 rows. A longer calendar period must be
// labelled as account credits, because other devices may have the same owner.
async function accountCredits(read,owner,start,end,title,plan){
  const seen=new Set(),entries=[]
  let cursor='',sum=0n,previous=Infinity
  for(let page=0;page<12;page++){
    const batch=await read('reward_credits',{cursor})
    if(batch.filter?.transaction_kind!=='heartbeat_reward_credit'||!Array.isArray(batch.transactions))throw Error()
    for(const entry of batch.transactions){
      const at=entry.created_at_unix
      if(!entry.transaction_id||seen.has(entry.transaction_id)||entry.transaction_kind!=='heartbeat_reward_credit'||
        !Number.isSafeInteger(at)||at>previous)throw Error()
      seen.add(entry.transaction_id)
      previous=at
      if(at<start||at>=end)continue
      const incoming=entry.flows.filter(f=>f.asset==='AIC'&&f.to?.address===owner)
      if(!incoming.length)throw Error()
      for(const flow of incoming){
        if(!/^[0-9]{1,24}$/.test(flow.amount_units))throw Error()
        sum+=BigInt(flow.amount_units)
        entries.push(stamp(at)+'  +'+money(amount(flow.amount_units)))
      }
    }
    if(previous<start||batch.has_more===false){
      return rows(title+t(' · 本机绑定账户的心跳奖励到账  ',' · Heartbeat credits to linked account  ')+money(amount(sum)),
        t('共 ','Credits · ')+num(entries.length)+t(' 笔',''),
        t('按账户流水统计，包含绑定到该账户的其他设备。','Account history includes any other devices linked to this account.'),
        ...(plan.detail?entries.slice(0,plan.limit):[]))
    }
    if(!batch.next_cursor||batch.next_cursor===cursor||!batch.transactions.length)throw Error()
    cursor=batch.next_cursor
  }
  throw Error()
}
async function rewardSummary(d,plan,now,read,owner){
  const period=plan.period,records=d.records
  if(!Array.isArray(records)||d.total_reward_aic==null)throw Error()
  let label,earned,count,recent=records
  if(period==='all'){
    label=t('本机累计心跳奖励','All-time rewards on this device')
    earned=d.total_reward_aic
    count=d.reward_grant_count
  }else if(windows[period]){
    label=windowName(period)
    const w=d.reward_windows?.find(w=>w.key===period)
    if(!w)return label+' · '+unknown()
    earned=w.total_reward_aic
    count=w.reward_grant_count
    recent=records.filter(r=>r.period_end_unix>w.window_start_unix&&r.period_end_unix<=w.window_end_unix)
  }else{
    const [start,end,title]=bounds(period,now)
    if(!title)return t('可按今天、昨天、近 7 天、30 天或 365 天查询。','Try today, yesterday, or the last 7, 30 or 365 days.')
    label=title+t('已结算奖励',' · settled rewards')
    const dates=records.map(r=>r.awarded_at_unix)
    if(dates.some(n=>!Number.isSafeInteger(n)) || ((d.history_truncated||d.reward_grant_count>records.length)&&Math.min(...dates)>start))
      return accountCredits(read,owner,start,end===now?end+1:end,title,plan).catch(()=>
        label+' · '+t('节点返回的明细未覆盖整个时段，无法准确合计。','Returned history does not cover this period.'))
    recent=records.filter(r=>r.awarded_at_unix>=start && (end===now?r.awarded_at_unix<=end:r.awarded_at_unix<end))
    earned=amount(recent.reduce((sum,r)=>sum+BigInt(r.reward_aic_units),0n))
    count=recent.length
  }
  const details=plan.detail?recent.slice(0,plan.limit):period==='all'?recent.slice(0,1):[]
  return rows(label+'  '+money(earned),t('结算 ','Grants · ')+num(count)+t(' 次',''),
    details.length?(plan.detail?t('最近的奖励明细','Most recent entries'):t('最近一次','Latest reward')):'',
    ...details.map(r=>stamp(r.awarded_at_unix)+'  +'+money(r.reward_aic)))
}
function apr(d,market,cost){
  const price=Number(market.marginal_price_usd_per_aic)
  if(!(price>0&&Number.isFinite(price)))return unknown()
  const lines=[]
  const add=(label,reward,seconds)=>{
    if(reward==null || !(seconds>0))return
    const annual=Number(reward)*price*31536000/seconds
    if(!Number.isFinite(annual))return
    lines.push(label+'  '+num((annual*100/cost).toFixed(2))+'%'+(annual>0?t(' · 静态回本约 ',' · Simple payback ~')+num((cost/annual).toFixed(2))+t(' 年',' years'):''))
  }
  const last=d.records?.[0]
  if(last)add(t('最近一期','Latest period'),last.reward_aic,last.period_end_unix-last.period_start_unix)
  for(const w of d.reward_windows||[])if(windows[w.key])add(windowName(w.key),w.total_reward_aic,w.window_seconds)
  return rows(t('设备成本 ','Device cost ')+money(cost,'USD'),t('按当前池价估算的年化收益率','Estimated APR at the current pool price'),...lines,
    lines.length?t('按已结算奖励折算，未扣电费和流量费。未来收益可能变化。','Based on settled rewards, before power and data costs. Future returns may vary.'):unknown())
}
function tradeRows(d,mine,limit){
  if(!Array.isArray(d.trades))throw Error()
  return rows(mine?t('本机账户最近成交','Recent account trades'):t('市场最近成交','Recent market trades'),
    !d.trades.length?t('暂无成交','No trades'):'',
    ...d.trades.slice(0,limit).map(r=>rows(stamp(r.created_at_unix),t('支付 ','Paid ')+money(r.input_amount,r.side==='buy'?'USD':'AIC'),
      t('收到 ','Received ')+money(r.output_amount,r.side==='buy'?'AIC':'USD'))))
}
function balance(d,label){
  if(d.aic_balance==null||d.usd_balance==null)throw Error()
  return rows(label,money(d.aic_balance),money(d.usd_balance,'USD'))
}
function activity(d,owner,limit){
  if(d.account.address!==owner)throw Error()
  const kinds={heartbeat_reward_credit:t('心跳奖励','Reward'),asset_transfer:t('转账','Transfer'),
    bancor_buy:t('买入','Buy'),bancor_sell:t('卖出','Sell')}
  const lines=d.activity.transactions.slice(0,limit).map(r=>{
    const flows=r.flows.filter(f=>(f.to?.address===owner||f.from?.address===owner)&&['AIC','USD'].includes(f.asset))
    return rows(stamp(r.created_at_unix)+'  '+(kinds[r.transaction_kind]||t('变动','Activity')),
      ...flows.map(f=>(f.to?.address===owner?'+':'−')+money(f.amount,f.asset)))
  })
  return rows(t('本机账户最近流水','Recent account activity'),...lines,lines.length?'':t('暂无流水','No activity'))
}
function pulseReport(p,state){
  const index=state.nodes.presets.indexOf(state.nodes.selected)
  return rows(t('本机心跳  ','Heartbeat  ')+(p.active?t('运行中','Running'):t('未开启','Off')),
    t('设备签名  系统密钥库 · 手机节点','Signer  System keystore · mobile node'),
    p.bound?t('已绑定本机账户','Linked to the local account'):t('未绑定本机账户','No linked account'),
    index<0?t('自定义心跳节点','Custom heartbeat node'):t('内置节点 ','Built-in node ')+(index+1),
    p.time?t('上次确认  ','Last confirmed  ')+stamp(p.time):'',
    p.count!=null?t('累计确认  ','Confirmations  ')+num(p.count):'',
    p.confirmed===false?t('最近一次确认失败，请在设置里检测节点连接。','Last confirmation failed. Test the node in Settings.'):
      p.time && p.eligible!=null?(p.eligible?t('上次确认已参与计奖','Last heartbeat eligible'):t('上次确认未计奖','Last heartbeat ineligible')):'')
}

export async function nniAnswer(plan,state,request,now=Math.floor(Date.now()/1000)){
  const cache=new Map()
  function load(op,params={}){
    const key=op+JSON.stringify(params)
    if(!cache.has(key))cache.set(key,Promise.resolve().then(()=>request(op,params)))
    return cache.get(key)
  }
  const read=(action,opt)=>load('nniRead',{action,...opt})
  const stats=async()=>{
    if(plan.actions.includes('rewards')&&state.pulse.bound){
      const d=await read('my_rewards').catch(()=>null)
      if(d?.network_rewards&&d.network_devices&&d.reward_policy)return d
    }
    return read('network_stats')
  }
  const unbound=t('查询本机奖励前，请在「设置 → 后台心跳」绑定本机账户。','Link this device in Settings → Background heartbeat to check rewards.')
  const help=t('可以问我本机挖了多少、全网产出、在线设备数、减半时间、账户余额、最近成交或 AIC 价格。','Ask about mining rewards, network totals, active devices, halving, balances, trades or AIC prices.')
  async function answer(action){
    switch(action){
      case 'privacy':return t('请勿在聊天中发送私钥或助记词。账户备份请前往「资产」。','Keep private keys and recovery phrases out of chat. Use Assets for backups.')
      case 'controls':return t('聊天只查询数据。请到「设置」管理心跳，在「资产」转账或到 Bancor 确认兑换。','Chat provides read-only information. Use Settings for heartbeat controls, Assets for transfers or Bancor to review a swap.')
      case 'help':return help
      case 'guide':return rows(t('在「设置 → 后台心跳」绑定账户并开启心跳。只有节点确认符合计奖条件，才会参加该期分配。','Link your account and enable Background heartbeat in Settings. Only eligible confirmations participate in each settlement.'),
        t('在「资产」查看上次确认。未计奖时检查网络、后台运行权限和节点连接。','Check the last confirmation in Assets. If missing, check connectivity and background permissions.'))
      case 'status':return pulseReport(await load('pulse'),state)
      case 'rewards':return state.pulse.bound?rewardSummary(await read('my_rewards'),plan,now,read,state.owner):unbound
      case 'apr':{
        if(!(plan.cost>0))return t('这台设备的成本是多少美元？例如「手机成本 300 美元，年化是多少？」','What did this device cost in USD? For example, “Estimate my mining APR for a $300 phone.”')
        if(!state.pulse.bound)return unbound
        const [rewards,market]=await Promise.all([read('my_rewards'),read('bancor_market')])
        return apr(rewards,market,plan.cost)
      }
      case 'network':{
        const n=(await stats()).network_rewards
        return rows(plan.period!=='all'?t('节点只提供全网累计值。','Only the all-time network total is available.'):'',
          t('全网累计发放的心跳奖励  ','Network heartbeat rewards distributed  ')+money(n.total_distributed_reward_aic),
          t('已结算 ','Settled periods · ')+num(n.settled_period_count)+t(' 期',''),n.latest_period_end_unix?t('截至 ','Through ')+stamp(n.latest_period_end_unix):'')
      }
      case 'supply':{
        const d=await read('supply'),asset=d.asset_supplies.find(v=>v.asset==='AIC')
        return t('AIC 总发行量  ','Total AIC issued  ')+money(asset?.total_issued)
      }
      case 'devices':{
        const d=(await stats()).network_devices
        return rows(t('全网已注册  ','Registered  ')+num(d.registered_device_count),t('累计激活  ','Activated  ')+num(d.activated_device_count),
          t('本统计周期活跃  ','Active in this window  ')+num(d.active_device_count),d.active_period_start_unix?stamp(d.active_period_start_unix)+' – '+stamp(d.active_period_end_unix):'')
      }
      case 'policy':{
        const p=(await stats()).reward_policy,w=p.device_weights
        return rows(p.rewards_ended?t('奖励发放已结束','Reward distribution has ended'):p.accepting_reward_heartbeats?t('正在接收计奖心跳','Eligible heartbeats accepted'):t('暂未接收计奖心跳','Reward heartbeats paused'),
          t('结算间隔  ','Settlement interval  ')+num(p.interval_seconds)+t(' 秒',' seconds'),
          t('每期奖励池  ','Reward pool per period  ')+money(p.current_reward_pool_aic),
          w?t('设备权重  硬件芯片 ','Weights  hardware ')+num(w.hardware)+t('，手机模拟芯片 ', ' · simulated ')+num(w.simulated):'',
          t('下次减半  ','Next halving  ')+stamp(p.next_halving_at_unix))
      }
      case 'balance':
        if(state.pulse.bound)return balance(await read('bancor_account'),t('本机账户可用余额','Local account balance'))
        if(!state.owner)return unbound
        const d=await load('balance',{pub:state.owner})
        if(d.account.address!==state.owner)throw Error()
        return balance(d.account,t('本机账户余额','Local account balance'))
      case 'activity':return state.owner?activity(await load('balance',{pub:state.owner}),state.owner,plan.limit):unbound
      case 'market':{
        const m=await read('bancor_market'),daily=m.daily_marginal_price
        return rows(t('AIC 池内单价  ','Pool price per AIC  ')+money(m.marginal_price_usd_per_aic,'USD'),
          daily?t('今日涨跌（UTC） ','Today (UTC)  ')+num(daily.change_percent)+'%':'',
          daily?t('开盘 / 最高 / 最低  ','Open / high / low  ')+[daily.open_usd_per_aic,daily.high_usd_per_aic,daily.low_usd_per_aic].map(num).join(' / ')+' USD':'',
          t('池内储备  ','Pool reserves  ')+money(m.aic_reserve),money(m.usd_reserve,'USD'),
          t('手续费率  ','Fee rate  ')+num(m.fee_bps/100)+'%',
          m.min_trade_aic?t('最低卖出  ','Minimum sell  ')+money(m.min_trade_aic):'',
          m.min_trade_usd?t('最低买入  ','Minimum buy  ')+money(m.min_trade_usd,'USD'):'',
          m.activation_fund?t('激活基金  ','Activation fund  ')+money(m.activation_fund.usd_balance,'USD'):'')
      }
      case 'trades':return tradeRows(await read('bancor_market_trades'),false,plan.limit)
      case 'myTrades':return state.pulse.bound?tradeRows(await read('bancor_account'),true,plan.limit):unbound
      case 'candles':{
        const d=await read('bancor_candles',plan.candles),c=d.candles
        if(!c.length)return unknown()
        const aic=c.reduce((n,v)=>n+BigInt(v.aic_volume_units),0n)
        const usd=c.reduce((n,v)=>n+BigInt(v.usd_volume_units),0n)
        return rows(stamp(c[0].bucket_start_unix)+' – '+stamp(Math.min(now,c[c.length-1].bucket_end_unix)),
          t('开盘 / 最高 / 最低 / 收盘','Open / high / low / close'),
          [c[0].open,Math.max(...c.map(v=>Number(v.high))).toFixed(12),Math.min(...c.map(v=>Number(v.low))).toFixed(12),c[c.length-1].close].map(num).join(' / ')+' USD',
          t('成交量  ','Volume  ')+money(amount(aic)),money(amount(usd),'USD'))
      }
      case 'quote':{
        if(!plan.quote)return t('请告诉我支付金额和币种，例如「100 USD 能换多少 AIC？」','Specify the amount to pay, for example “How much AIC for 100 USD?”')
        const p=plan.quote, buy=p.side==='buy'
        const value=units(p.input_amount)
        const q=await load('quote',{...p,input_amount:amount(value)})
        if(q.input_units!==value||p.side!==q.side)throw Error()
        return rows(t('兑换试算，未提交交易','Preview only. No trade submitted.'),
          t('支付  ','Pay  ')+money(amount(value),buy?'USD':'AIC'),t('预计收到  ','Estimated output  ')+money(amount(q.output_units),buy?'AIC':'USD'),
          t('手续费  ','Fee  ')+money(amount(q.fee_units),buy?'USD':'AIC'),t('最低收到  ','Minimum received  ')+money(amount(q.min_output_units),buy?'AIC':'USD'))
      }
      default:return help
    }
  }
  const replies=await Promise.all(plan.actions.map(async action=>{
    try{return await answer(action)}
    catch(e){return t('本项数据暂时无法核实，请稍后重试。','Could not verify this result. Please try again.')}
  }))
  return [...new Set(replies)].join('\n\n')+(cache.size?'\n\n'+t('查询于 ','Checked ')+stamp(now):'')
}
