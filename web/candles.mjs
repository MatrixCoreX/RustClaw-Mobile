// The pool reports prices at 12 decimals, independently of 8-decimal AIC amounts.
// Keep those units exact until converting relative distances into screen pixels.
function units(raw,places){
  if(typeof raw!=='string' || !/^\d{1,20}(?:\.\d+)?$/.test(raw))throw Error('Invalid decimal')
  const [whole,part='']=raw.split('.')
  if(part.length>places)throw Error('Invalid precision')
  return BigInt(whole+part.padEnd(places,'0'))
}

export function decimal(value,places=12,minPlaces=0){
  const text=String(value).padStart(places+1,'0')
  const part=text.slice(-places).replace(/0+$/,'').padEnd(minPlaces,'0')
  return text.slice(0,-places)+(part?'.'+part:'')
}

export function readCandles(data,interval){
  if(!Array.isArray(data?.candles) || data.candles.length>96 ||
    (data.interval_seconds!=null && data.interval_seconds!==interval) ||
    (data.price_kind!=null && data.price_kind!=='pool_marginal_usd_per_aic'))throw Error('Invalid series')
  const bars=data.candles.map(c=>{
    const start=c.bucket_start_unix
    const [open,high,low,close]=[c.open,c.high,c.low,c.close].map(v=>units(v,12))
    const trades=c.trade_count
    if(!Number.isSafeInteger(start) || start<0 || start>8640000000000 ||
      c.bucket_end_unix!==start+interval || !Number.isSafeInteger(trades) || trades<0 ||
      high<open || high<close || low>open || low>close)throw Error('Invalid candle')
    return {start,open,high,low,close,trades,volume:units(c.aic_volume,8)}
  }).sort((a,b)=>a.start-b.start)
  // The server emits flat candles even for idle buckets. A missing bucket is a data error.
  if(bars.some((b,i)=>i && b.start!==bars[i-1].start+interval))throw Error('Incomplete series')
  return bars
}

export function rangeStats(bars){
  const stats={...bars[0],peak:0n,volume:0n,trades:0}
  for(const b of bars){
    if(b.high>stats.high)stats.high=b.high
    if(b.low<stats.low)stats.low=b.low
    if(b.volume>stats.peak)stats.peak=b.volume
    stats.close=b.close
    stats.volume+=b.volume
    stats.trades+=b.trades
  }
  return stats
}

export function priceScale({high,low},top,bottom){
  const span=high-low
  const ticks=new Set()
  for(let i=0n;i<=4n;i++)ticks.add(low+span*i/4n)
  return {ticks:[...ticks],y:value=>span===0n?(top+bottom)/2:
    top+(bottom-top)*Number(high-value)/Number(span)}
}
