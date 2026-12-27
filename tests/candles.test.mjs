import {test} from 'node:test'
import assert from 'node:assert/strict'
import {decimal,priceScale,rangeStats,readCandles} from '../web/candles.mjs'

const bar=(n,overrides={})=>({
  bucket_start_unix:n*3600,bucket_end_unix:(n+1)*3600,
  open:'0.000019928827',close:'0.000019928827',high:'0.000019928827',low:'0.000019928827',
  aic_volume:'0.00000000',trade_count:0,...overrides
})
const parse=(...candles)=>readCandles({interval_seconds:3600,candles},3600)

test('candles preserve one price tick and every atomic unit across a window',()=>{
  const list=parse(bar(1,{open:'0.000019928828',high:'0.000019928829',trade_count:2,aic_volume:'0.00000001'}),
    bar(0,{close:'0.000019928828',high:'0.000019928828',low:'0.000019928826',trade_count:1,aic_volume:'90071992.54740992'}))
  const stats=rangeStats(list)
  assert.deepEqual(list.map(b=>b.start),[0,3600])
  assert.equal(stats.high,19928829n)
  assert.equal(stats.low,19928826n)
  assert.equal(stats.open,19928827n)
  assert.equal(stats.close,19928827n)
  assert.equal(stats.trades,3)
  assert.equal(decimal(stats.peak,8),'90071992.54740992')
  assert.equal(decimal(stats.volume,8),'90071992.54740993')
  assert.equal(decimal(list[0].close),'0.000019928828')
  assert.equal(decimal(20000000n,12,12),'0.000020000000')
  const {ticks,y}=priceScale(stats,10,100)
  assert.deepEqual(ticks.map(y),[100,70,40,10])
})

test('an empty feed, a flat period and a single wick have distinct geometry',()=>{
  assert.deepEqual(parse(),[])
  const stats=rangeStats(parse(bar(1)))
  const flat=priceScale(stats,0,100)
  assert.equal(flat.ticks.length,1)
  assert.equal(flat.y(stats.close),50)
  assert.equal(stats.volume,0n)
  const wick=rangeStats(parse(bar(1,{high:'0.000019928828'})))
  assert.equal(priceScale(wick,0,100).y(wick.close),100)
})

test('never draw a misleading range for malformed, duplicate or missing buckets',()=>{
  for(const patch of [{low:'1'},{high:'0'},{close:'1e-5'},{open:null},{open:'0.0000000000001'},
    {bucket_end_unix:1},{trade_count:-3},{aic_volume:'-1'},{bucket_start_unix:null}])
    assert.throws(()=>parse(bar(0,patch)))
  assert.throws(()=>parse(bar(0),bar(0)))
  assert.throws(()=>parse(bar(0),bar(2)))
  assert.throws(()=>readCandles({candles:[bar(0)],interval_seconds:3600},300))
  assert.throws(()=>readCandles({candles:[],price_kind:'other'},3600))
})
