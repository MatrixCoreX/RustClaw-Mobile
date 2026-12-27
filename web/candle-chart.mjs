import {t} from './i18n.mjs'
import {decimal,priceScale,rangeStats,readCandles} from './candles.mjs'

const direction=b=>b.close>b.open?'gain':b.close<b.open?'loss':'flat'
const pad=n=>String(n).padStart(2,'0')
function stamp(start,part='full'){
  const d=new Date(start*1000)
  const day=pad(d.getMonth()+1)+'/'+pad(d.getDate()), time=pad(d.getHours())+':'+pad(d.getMinutes())
  return part==='day'?day:part==='time'?time:day+' '+time
}

function svg(parent,tag,attrs,text){
  const item=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [key,value] of Object.entries(attrs))item.setAttribute(key,value)
  if(text!=null)item.textContent=text
  parent.append(item)
  return item
}

function draw(plot,bars,stats,interval){
  const width=plot.clientWidth, height=plot.clientHeight
  const base=height-23, bottom=base-(stats.peak?45:14)
  const {y,ticks}=priceScale(stats,13,bottom)
  const axis=Math.max(...ticks.map(v=>decimal(v).length),decimal(stats.close).length,14)*6.65+9
  const right=Math.max(40,width-axis), step=right/bars.length
  const x=i=>step*(i+.5), body=Math.min(16,Math.max(1,step*.7))
  const frame=document.createDocumentFragment()
  for(const price of ticks){
    const row=y(price)
    svg(frame,'path',{d:'M0 '+row+'H'+right,class:'gridLine'})
    if(Math.abs(row-y(stats.close))>=18)
      svg(frame,'text',{x:width-3,y:row+4,'text-anchor':'end'},decimal(price,12,12))
  }
  svg(frame,'path',{d:'M0 '+y(stats.close)+'H'+right,class:'lastLine'})
  svg(frame,'rect',{x:right+2,y:y(stats.close)-10,width:axis-2,height:20,rx:5,class:'lastTag'})
  svg(frame,'text',{x:width-4,y:y(stats.close)+4,'text-anchor':'end',class:'lastPrice'},decimal(stats.close,12,12))
  if(stats.peak)svg(frame,'path',{d:'M0 '+(base-32)+'H'+right,class:'gridLine'})
  bars.forEach((b,i)=>{
    const group=svg(frame,'g',{class:'bar '+direction(b)})
    if(b.high!==b.low)svg(group,'path',{d:'M'+x(i)+' '+y(b.high)+'V'+y(b.low)})
    const top=y(b.open),end=y(b.close),h=Math.max(1.6,Math.abs(top-end))
    svg(group,'rect',{x:x(i)-body/2,y:(top+end-h)/2,width:body,height:h,rx:.55})
    if(b.volume){
      const v=Math.max(1.5,Number(b.volume)/Number(stats.peak)*28)
      svg(group,'rect',{x:x(i)-body/2,y:base-v,width:body,height:v,rx:.55,class:'volBar'})
    }
  })
  const first=bars[0].start,last=bars[bars.length-1].start
  const part=interval===86400 || last-first>=3*86400?'day':
    stamp(first,'day')===stamp(last,'day')?'time':'full'
  const labels=Math.min(bars.length,Math.max(1,Math.floor(right/(part==='full'?79:49))))
  for(let j=0;j<labels;j++){
    const i=labels===1?bars.length-1:Math.round(j*(bars.length-1)/(labels-1))
    const anchor=j===0?'start':j===labels-1?'end':'middle'
    svg(frame,'text',{x:anchor==='start'?0:anchor==='end'?right:x(i),y:height-5,'text-anchor':anchor},stamp(bars[i].start,part))
  }
  // Keep the candle layer stable while the pointer moves.
  const cursor=svg(frame,'g',{class:'crosshair',visibility:'hidden'})
  const lines=svg(cursor,'path',{})
  const dot=svg(cursor,'circle',{r:3.5})
  plot.replaceChildren(frame)
  return {step,focus(i){
    cursor.setAttribute('visibility',i==null?'hidden':'visible')
    if(i==null)return
    const row=y(bars[i].close)
    lines.setAttribute('d','M'+x(i)+' 3V'+base+'M0 '+row+'H'+right)
    dot.setAttribute('cx',x(i))
    dot.setAttribute('cy',row)
  }}
}

export function setupCandleChart({$,request,paintMarket}){
  const plot=$('plot'),buttons=Array.from($('periods').querySelectorAll('button'))
  const levels=[16,32,64,96]
  let interval=Number(buttons.find(b=>b.getAttribute('aria-pressed')==='true').dataset.seconds)
  let seq=0,level=1,all=[],bars=[],stats,chart,selected=null,status='empty',source=null

  function describe(i){
    selected=i
    chart.focus(i)
    const current=bars[i] || stats
    const day=interval===86400?'day':'full'
    const time=i==null?t('近 '+bars.length+' 根 · 滑动查看','Last '+bars.length+' · Slide to inspect'):stamp(current.start,day)
    $('chartTime').textContent=time
    $('overview').hidden=i==null
    const keys=['open','high','close','low']
    const digits=Math.max(...keys.map(key=>decimal(current[key]).split('.')[1]?.length||0))
    const prices=[]
    for(const key of keys){
      const el=$(key+'Price')
      el.textContent=decimal(current[key],12,digits)
      prices.push(el.previousElementSibling.textContent+' '+el.textContent)
    }
    $('closePrice').className=direction(current)
    const value=decimal(current.volume,8).replace(/^\d+/,whole=>whole.replace(/\B(?=(\d{3})+(?!\d))/g,','))
    const volume=current.trades?t('成交量 ','Volume ')+value+' AIC · '+current.trades+
      t(' 笔',current.trades===1?' trade':' trades'):t('该时段无成交','No trades in this period')
    $('volume').textContent=volume
    plot.setAttribute('aria-valuemax',bars.length)
    plot.setAttribute('aria-valuenow',(i??bars.length-1)+1)
    plot.setAttribute('aria-valuetext',[time,...prices,volume].join(', '))
  }

  function render(){
    $('chartToggle').textContent=$('chartPanel').hidden?t('展开 K 线','Show chart'):t('收起 K 线','Hide chart')
    const ready=status==='ready'
    $('chartStatus').hidden=ready
    $('candleView').hidden=!ready
    if(!ready){
      $('retryChart').hidden=status==='loading'
      $('chartHint').textContent=status==='loading'?t('正在加载 K 线…','Loading chart…'):
        status==='empty'?t('此周期暂无行情','No data for this interval'):t('K 线加载失败','Chart unavailable')
      return
    }
    if(!plot.clientWidth)return
    bars=all.slice(-levels[level])
    stats=rangeStats(bars)
    $('zoomOut').disabled=bars.length===all.length
    $('zoomIn').disabled=level===0 || bars.length<=levels[0]
    chart=draw(plot,bars,stats,interval)
    describe(selected)
  }

  async function load(){
    const job=++seq
    selected=null
    chart=null
    status='loading'
    for(const b of buttons)b.setAttribute('aria-pressed',String(Number(b.dataset.seconds)===interval))
    render()
    try{
      const data=await request('candles',{interval,count:levels[levels.length-1]})
      if(job!==seq)return
      all=readCandles(data,interval)
      source=data
      status=all.length?'ready':'empty'
    }catch{
      if(job!==seq)return
      status='error'
    }
    render()
    paintMarket()
  }

  for(const button of buttons)button.onclick=()=>{
    const next=Number(button.dataset.seconds)
    if(interval===next)return
    interval=next
    load()
  }
  $('chartToggle').onclick=()=>{
    const panel=$('chartPanel')
    panel.hidden=!panel.hidden
    $('chartToggle').setAttribute('aria-expanded',String(!panel.hidden))
    render()
  }
  $('retryChart').onclick=load
  $('overview').onclick=()=>describe(null)
  function zoom(delta){
    if(!chart)return
    if(delta<0)while(level>0 && levels[level-1]>=bars.length)level--
    level=Math.min(levels.length-1,Math.max(0,level+delta))
    selected=null
    render()
  }
  $('zoomIn').onclick=()=>zoom(-1)
  $('zoomOut').onclick=()=>zoom(1)

  function inspect(event){
    if(!chart)return
    const i=Math.floor((event.clientX-plot.getBoundingClientRect().left)/chart.step)
    const nearest=Math.max(0,Math.min(bars.length-1,i))
    if(selected!==nearest)describe(nearest)
  }
  plot.onpointerdown=e=>{
    if(!chart || !e.isPrimary || e.button!==0)return
    plot.setPointerCapture(e.pointerId)
    inspect(e)
  }
  plot.onpointermove=e=>{if(plot.hasPointerCapture(e.pointerId))inspect(e)}
  plot.onkeydown=e=>{
    if(!chart)return
    const pos=selected??bars.length-1
    const actions={ArrowLeft:Math.max(0,pos-1),ArrowRight:Math.min(bars.length-1,pos+1),Home:0,End:bars.length-1,Escape:null}
    if(Object.prototype.hasOwnProperty.call(actions,e.key)){
      e.preventDefault()
      describe(actions[e.key])
    }
  }
  const resize=()=>{if(chart && plot.clientWidth)render()}
  if(typeof ResizeObserver==='function')new ResizeObserver(resize).observe(plot)
  else window.addEventListener('resize',resize)
  return {load,render,leave(){seq++;chart=null},price(market){
    // Only use the more precise close when it describes the exact same pool snapshot.
    if(status!=='error' && all.length && source?.market_id && source.market_id===market?.market_id &&
      Number.isSafeInteger(source.market_version) && source.market_version===market.version)
      return decimal(all[all.length-1].close)
    return market?.marginal_price_usd_per_aic
  }}
}
