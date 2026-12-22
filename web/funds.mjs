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
