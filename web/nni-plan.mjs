// Read-only capability selection. No user text is used as an endpoint or signer input.
const network=/全网|全球|全平台|总共发放|累计发放|总共挖|累计产生|总计发放|总共产出|产出总|累计产出|累计产量|整个网络|全系统|一共发行|总发行|总产量|总量|所有设备|全链|network.wide|network total|across the network|worldwide|total (?:aic )?supply|network.*distributed/
const own=/我|本人|本机|这台|本设备|我的手机|\b(my|i|mine|this device|this phone)\b/
const income=/挖|采矿|矿工|产币|产出|出币|赚|收益|奖励|分红|结算|到账|发放|产量|产生|发了多少|收获|分了多少|拿了多少|reward|earn|payout|mined|mining|generated|produced|distributed/
const topic=/(?<![a-z])(?:nni|aic|bancor)(?![a-z])|班科|心跳|矿池|挖矿|矿机|矿量|挖了|挖到|挖多少|挖出|挖的|挖币|产币|全网|产量|总发行|币价|奖励池|设备权重|减半|heartbeat|mine[d]? (so far|today)|\bmining\b/
const status=/心跳|在线吗|连接状态|设备状态|绑定状态|参与资格|签名来源|是否绑定|节点|掉线|heartbeat|signer|\bnode\b|online|status/
const policy=/减半|周期|多久|多长时间|间隔|每期|一轮|每轮|权重|分配|奖池|奖励池|奖励机制|下一次|下次结算|halv|schedule|interval|pool reward|reward pool|distribution|weight|next settlement/
const devices=/几台|多少台|多少人|设备数|多少设备|几台设备|设备量|矿工数|参与人数|注册量|激活数|活跃|在线设备|在线数|how many (phones|devices|miners)|active (nni )?devices|registered devices/
const balance=/余额|资产|钱包|还剩|持有|持仓|有多少(个|枚)?(币|钱|aic|usd)|我剩|我的币|balance|wallet|holdings|how much (aic|usd) do i have/
const records=/明细|记录|历史|列表|逐笔|最近\s*\d*\s*(笔|条|次|期)|每笔|最近的|上一期|最新一次|最后一次|上次|history|latest|last \d+ (reward|trade)|records/
const market=/币价|报价|价格|行情|涨|跌|市价|单价|值多少|值几|流动性|储备|资金池|池子|兑换池|手续费|费率|滑点|最低|最少兑换|激活基金|启动资金|bancor|班科|price|market|reserve|liquidity|fee|pool/
const quotes=/能?换|兑[换成]|能买|买入|卖出|卖掉|买多少|买几|卖多少|换算|报价|预估|能得|值多少|quote|swap|exchange|sell|\bbuy\b|how much.*(for|worth)/
const trends=/k\s*线|走势|历史价格|历史行情|成交量|蜡烛|ohlc|candles?|trend|price history|volume/
const trades=/交易记录|市场成交|成交记录|成交明细|最近成交|最新成交|最近交易|最近.*笔交易|买卖记录|兑换记录|交易历史|历史交易|成交价|recent (aic |market |aic market )?trades|market trades|trade history|my trades/
const transfers=/转账|转入|转出|流水|收款|支出|收支|transfer|payment history|activity/
const rate=/年化|年收益率|回本|回报率|\bapr\b|annualized|annualised|payback/
const period=/今[天日]|昨天|昨日|前天|过去|最近|近\s*\d|这周|本周|这月|本月|上周|上个月|一周|一个月|一年|today|yesterday|week|month|year|last \d|past \d|24\s*(小时|h)/
const guide=/怎么|如何|怎样|为什么|为啥|什么意思|什么是|是什么|规则|how (to|do i|can i)|why|what is nni/
const action=/^(请|麻烦)?(帮我|给我|替我|现在|立即|马上|直接|请|执行|\s)*(转账|转给|转出|提现|下单|买入|卖出|兑换|开启|关闭|停止|启动|绑定|切换|send |transfer |buy |sell |enable |disable |stop |start |switch )/

function duration(s){
  if(/7 days/.test(s))return 'week'
  const count=Number(s.match(/(\d+)\s*(天|日|days?)/)?.[1])
  if(/昨天|昨日|yesterday/.test(s))return 'yesterday'
  if(/前天/.test(s))return 'before'
  if(/今天|今日|today/.test(s))return 'today'
  if(/24\s*(小时|h)|一天能挖|一天挖/.test(s)||count===1)return 'day'
  if(/本周|这周|this week/.test(s))return 'calendarWeek'
  if(/本月|这个月|这月|this month/.test(s))return 'calendarMonth'
  if(/上周|上个月/.test(s))return 'unsupported'
  if(count===365||/年|year/.test(s.replace(/年化|年收益率|annualized|annualised/g,'')))return 'year'
  if(count===30||/月|month/.test(s))return 'month'
  if(count===7||/周|星期|week/.test(s))return 'week'
  return count?'unsupported':'all'
}

function quoteArgs(s){
  const m=s.match(/(\d{1,11}(?:\.\d{1,8})?)\s*(?:个|枚|块)?\s*(aic|usd|美元|美金|刀|u\b)/)
  if(!m)return null
  const side=m[2]==='aic'?'sell':'buy'
  if((side==='sell'&&/买入\s*$|\bbuy\s*$/.test(s.slice(0,m.index)))||
    (side==='buy'&&/卖出\s*$|\bsell\s*$/.test(s.slice(0,m.index))))return null
  return {side,input_amount:m[1],slippage_bps:50}
}
function candleArgs(s){
  const opts=[[/15\s*(分钟|m\b)/,900],[/5\s*(分钟|m\b)/,300],[/1\s*(分钟|m\b)/,60],
    [/4\s*(小时|h\b)/,14400],[/日线|1d\b|天|days?/,86400],[/周线|1w\b/,604800],[/年线|1y\b/,31536000]]
  const interval=opts.find(([re])=>re.test(s))?.[1]||3600
  const n=Number(s.match(/(?:近|最近|过去|last |past )\s*(\d+)\s*(?:根|天|小时|days?|hours?|candles?)/)?.[1])
  return {interval,count:Math.min(300,n||24)}
}

export function nniPlan(input,previous=null){
  const s=input.normalize('NFKC').toLowerCase().trim()
  if(!s || s.length>700 || /https?:\/\/|www\.|[a-z0-9]{42,}/i.test(s))return null
  const personalMining=/我(?:的|这台|手机|本机|今天|昨天|一共|总共|累计|已经|最近)*(?:挖|赚了多少|奖励|收益|矿|年化|余额|钱包)|我有多少(?:币|钱)|本机(?:挖|奖励|收益)|设备(?:奖励|收益|成本)/
  const ledger=/总共产出|总共挖|累计挖|产出总量|产生的?总量|现在产生|累计产生|累计奖励|网络总产|有多少矿工|交易流水|奖励记录|奖励明细|收益明细|市场成交|活跃设备|奖励年化|挖了几|昨天挖|今天挖/
  const scoped=topic.test(s)||personalMining.test(s)||ledger.test(s)||
    /how much (?:have i|did i) (?:earn|mine)|my (?:rewards?|balance|trades|earnings)|^总量[?。!\s]*$/.test(s)
  const follow=previous && s.length<80 && /^(那|再看|再查|还有|查下|what about |and )?(今天|昨日|昨天|前天|最?近\s*\d+\s*天|这周|本周|本月|today|yesterday|last week|我|我的|本机|全网|总共|累计|一共|明细|收益|记录|最近|价格|余额|权重|节点|换算|年化|多少|mine|network|history|total|price|balance|[0-9.]+ ?(美元|美金|usd|刀))(的收益|呢|的呢|多少|是多少|怎么样)?[?。!\s]*$/.test(s)
  if(!scoped && !follow)return null
  if(/比特币|以太坊|\bbtc\b|\beth\b|彩票|黄金|股票|基金净值|挖土|挖坑|挖掘机/.test(s) && !/nni|aic/.test(s))return null
  if(/开采比特币|挖矿病毒|挖矿木马|aicp|aicpa/.test(s))return null
  if(/私钥|助记词|密钥|private key|seed phrase/.test(s))return {actions:['privacy']}
  if(action.test(s) && !/多少|几枚|预估|模拟|试算|报价|估算|how much|quote/.test(s))return {actions:['controls']}
  const actions=new Set(), add=(...items)=>items.forEach(k=>actions.add(k))
  const personal=own.test(s.replace(/帮我|给我|为我|告诉我/g,'')), terms=income.test(s)
  const global=/全网|全球|全平台|整个网络|所有设备|产生的?总量|网络总产|network/.test(s) || !personal&&
    (network.test(s)||/现在有多少aic|总共.*aic|aic.*一共|累计.*发币|aic.*产出/.test(s))
  const limit=Math.min(20,Number(s.match(/(\d+)\s*(?:条|期|次|笔|trades?|rewards?)/)?.[1])||5)
  const plan={actions:[],limit,period:duration(s),detail:records.test(s)}
  if(rate.test(s) || (follow && previous.actions.includes('apr') && /\d/.test(s))){
    const cost=s.match(/(?:成本|设备价格|手机价格|花了|costs?|price)\s*(?:是|为|了|of|:)?\s*\$?\s*(\d+(?:\.\d+)?)(?![\d.])/)
      || s.match(/(\d+(?:\.\d+)?)\s*(?:美金|美元|usd|刀)/)||s.match(/\$(\d+(?:\.\d+)?)/)
    plan.cost=/人民币|元人民币|cny|rmb|元(?!美)/.test(s.replaceAll('美元',''))?0:Number(cost?.[1]||0)
    add('apr')
  } else if(quotes.test(s)&&(/\d/.test(s)||/兑换|预估|报价|quote|swap/.test(s))&&!trades.test(s)&&!transfers.test(s)&&!/手续费|费率|最低|最少/.test(s)){
    plan.quote=quoteArgs(s)
    add('quote')
  } else {
    if(trends.test(s)){add('candles');plan.candles=candleArgs(s)}
    if(trades.test(s))add(personal?'myTrades':'trades')
    if(transfers.test(s))add('activity')
    if((!global||personal) && (balance.test(s) || /我有多少|还剩多少/.test(s)))add('balance')
    if(devices.test(s)||/网络状态|网络统计|全网概况|network stats/.test(s))add('devices')
    if(policy.test(s))add('policy')
    if(/总量|总发行|发行量|供应量|流通量|supply|现在有多少aic/.test(s) && (!personal||global||!terms))add('supply')
    if(global && ((!actions.size || actions.has('supply')) || /全网.*(奖励|产出|发放|总计)/.test(s)))add('network')
    if((terms && (!global||personal) && (!actions.size||personal||plan.detail||period.test(s))) ||
       /我.*挖|挖了多少|挖到多少|挖多少|我的收益/.test(s) && !global ||
       follow && personal && !actions.size)add('rewards')
    if(status.test(s) && (!actions.size || /状态|正常|运行|掉线|签名来源|节点|status|online|绑定|开启|停止/.test(s)))add('status')
    if((market.test(s)&&!actions.has('candles')&&!trades.test(s)&&!/奖励池|奖池/.test(s))||/aic.*(多少钱|几美元)/.test(s))add('market')
    if(guide.test(s) && /挖|参与|开启|心跳|奖励|绑定|为什么|为啥|how to|why/.test(s))add('guide')
    if(!actions.size&&follow){
      for(const k of previous.actions)if(['rewards','network','balance','market','activity','trades','myTrades','policy','devices','status'].includes(k))add(k)
      if(!actions.size&&previous.actions.includes('apr'))add('rewards')
    }
    if(!actions.size && /概览|概况|总结|汇总|报告|怎么样|summary|overview|^nni[?？]?$/.test(s))add('status','rewards','network','devices','balance','market')
    if(!actions.size && /nni|aic|挖矿|心跳/.test(s))add('help')
  }
  if(!actions.size)return null
  plan.actions=[...actions]
  return plan
}
