import {t} from './i18n.mjs'
import {amount, units} from './wallet.mjs'

// Keep the market and its separate funding account out of the spendable balance.
// Format server decimals as strings so even the last atomic unit survives.
export function marketReserves(market){
  function display(value,symbol){
    if(typeof value!=='string' || !/^(0|[1-9]\d{0,10})(\.\d{1,8})?$/.test(value))
      return t('暂不可用','Unavailable')
    const [integer,fraction='']=value.split('.')
    const whole=integer.replace(/\B(?=(\d{3})+(?!\d))/g,',')
    const digits=fraction.replace(/0+$/,'')
    return whole+(digits?'.'+digits:'')+' '+symbol
  }
  return {
    aic:display(market?.aic_reserve,'AIC'),
    usd:display(market?.usd_reserve,'USD'),
    funding:display(market?.activation_fund?.usd_balance,'USD')
  }
}

// Only use the selected account. Pool reserves and outstanding rewards are not spendable.
export function accountFunds(account,pub) {
  if(!pub || account?.address!==pub)throw Error(t('余额对应的账户不一致，请刷新','Account mismatch. Refresh the balance.'))
  const read=asset=>{
    const value=account[asset+'_balance_units']
    if(typeof value!=='string' || !/^(0|[1-9]\d{0,18})$/.test(value) ||
        BigInt(value)>9223372036854775807n)throw Error(t('余额数据异常，请刷新','Invalid balance. Refresh and try again.'))
    return value
  }
  return {pub,AIC:read('aic'),USD:read('usd')}
}

export function paymentState({funds,pub,owner,side,value='',error=''}) {
  const sell=side==='sell', asset=sell?'AIC':'USD'
  const output={asset,display:'—',max:'',hint:'',canTrade:false}
  const unavailable=hint=>({...output,hint})
  if(!pub)return unavailable(t('在资产页创建或导入账户后即可兑换','Create or import an account in Assets to trade.'))
  if(error)return unavailable(t('余额查询失败，请点右上角刷新','Balance unavailable. Tap Refresh in the top right.'))
  if(funds?.pub!==pub)return unavailable(t('正在查询账户余额…','Checking your balance…'))
  output.display=amount(funds[asset])+' '+asset
  if(pub!==owner)return unavailable(t('当前为只读账户，请到资产页切换至本机账户','Read-only account. Switch to your local account in Assets.'))
  if(funds[asset]==='0')return unavailable(sell?t('暂无可卖出的 AIC','No AIC available to sell.'):t('暂无可用 USD，可先卖出 AIC 换取 USD','No USD available. Sell AIC to get USD.'))
  // Bancor deducts the fee from the input, so the full balance is usable.
  output.max=amount(funds[asset])
  if(value.trim()){
    let requested
    try {requested=units(value)} catch (e){return unavailable(e.message)}
    if(BigInt(requested)>BigInt(funds[asset]))return unavailable(asset+t(' 可用余额不足，请减少金额',' balance is too low. Enter a smaller amount.'))
    output.canTrade=true
  }
  return output
}

// Describe the policy from the same market snapshot as the reserves. Only the server moves funds.
export function poolRule(market){
  const rule=market?.activation_fund_liquidity
  if(rule?.enabled===false || market?.status==='disabled')
    return t('当前未开启自动补充。','Automatic top-ups are off.')
  const unavailable=t('暂时无法读取补充规则，请刷新行情。','Refresh the market to load the top-up rule.')
  const seconds=rule?.interval_seconds
  if(rule?.enabled!==true || !Number.isSafeInteger(seconds) || seconds<1)return unavailable
  const interval=seconds%60===0?(seconds/60)+t(' 分钟',' min'):seconds+t(' 秒',' sec')
  const percent=value=>typeof value==='string' && /^(0|[1-9]\d{0,2})(\.\d{1,8})?$/.test(value) && Number(value)<=100
  if(rule.strategy==='fixed_v1' && percent(rule.percentage) && Number(rule.percentage)>0)
    return t(`每 ${interval}，系统按资金池 USD 余额的 ${rule.percentage}% 向市场池补充资金。`,
      `Every ${interval}, the system moves ${rule.percentage}% of the funding pool’s USD balance into the market pool.`)
  const target=rule.target_bancor_share_percentage, tolerance=rule.deadband_percentage
  if(rule.strategy!=='dynamic_balance_v1' || !percent(target) || !Number(target) ||
    !percent(tolerance) || Number(tolerance)>=100)return unavailable
  return t(`每 ${interval}检查一次。市场池的目标是持有两池 USD 总额的 ${target}%。缺口超过目标金额的 ${tolerance}% 时才分批补入，超过目标时不回拨。`,
    `Every ${interval}, the system checks the market pool against its target of ${target}% of the combined USD. It tops up in steps only if the gap exceeds ${tolerance}% of the target amount. Any excess stays in the market pool.`)
}
