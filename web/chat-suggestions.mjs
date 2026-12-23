import {t} from './i18n.mjs'

export function questionGroups(){
  return [
    [t('我挖了多少？','How much have I mined?'),t('今天我挖了多少？','My mining rewards today'),
      t('我的奖励（近 7 天）','My rewards over 7 days'),t('我的奖励明细','My reward history'),t('心跳状态','Heartbeat status')],
    [t('现在产生的总量多少？','Total AIC supply'),t('全网活跃设备数','Active NNI devices'),
      t('NNI 奖励权重和减半','NNI weights and halving'),t('全网已发多少奖励？','NNI network rewards distributed')],
    [t('我的 AIC 余额','My AIC balance'),t('我的 AIC 流水','My AIC activity'),
      t('AIC 价格和手续费','AIC price and fees'),t('最近的市场成交','Recent AIC trades')]
  ]
}

export function sampleQuestions(last,context){
  const groups=questionGroups()
  if(context?.plan.actions.includes('rewards'))groups[0].push(t('那昨天呢？','Yesterday?'))
  return groups.map((group,i)=>{
    const options=group.filter(q=>q!==last[i] && q!==context?.question)
    return options[Math.floor(Math.random()*options.length)]
  })
}
