import {amount, units} from './wallet.mjs'

// Only use the selected account. Pool reserves and outstanding rewards are not spendable.
export function accountFunds(account,pub) {
  if(!pub || account?.address!==pub)throw Error('余额对应的账户不一致，请刷新')
  const read=asset=>{
    const value=account[asset+'_balance_units']
    if(typeof value!=='string' || !/^(0|[1-9]\d{0,18})$/.test(value) ||
        BigInt(value)>9223372036854775807n)throw Error('余额数据异常，请刷新')
    return value
  }
  return {pub,AIC:read('aic'),USD:read('usd')}
}

export function paymentState({funds,pub,owner,side,value='',error=''}) {
  const sell=side==='sell', asset=sell?'AIC':'USD'
  const output={asset,display:'—',max:'',hint:'',canTrade:false}
  const unavailable=hint=>({...output,hint})
  if(!pub)return unavailable('在资产页创建或导入账户后即可兑换')
  if(error)return unavailable('余额查询失败，请点右上角刷新')
  if(funds?.pub!==pub)return unavailable('正在查询账户余额…')
  output.display=amount(funds[asset])+' '+asset
  if(pub!==owner)return unavailable('当前为只读账户，请到资产页切换至本机账户')
  if(funds[asset]==='0')return unavailable(sell?'暂无可卖出的 AIC':'暂无可用 USD，可先卖出 AIC 换取 USD')
  // Bancor deducts the fee from the input, so the full balance is usable.
  output.max=amount(funds[asset])
  if(value.trim()){
    let requested
    try {requested=units(value)} catch (e){return unavailable(e.message)}
    if(BigInt(requested)>BigInt(funds[asset]))return unavailable(asset+' 可用余额不足，请减少金额')
    output.canTrade=true
  }
  return output
}
