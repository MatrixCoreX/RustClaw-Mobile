import {secp256k1 as k1} from '@noble/curves/secp256k1.js'
import {bytesToHex,hexToBytes,utf8ToBytes} from '@noble/hashes/utils.js'
import {base58} from '@scure/base'
import {address,units,amount} from './wallet.mjs'
import {t,locale} from './i18n.mjs'

export const countries="AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(' ')
export function regionNames(){
  const names=new Intl.DisplayNames([locale()],{type:'region'})
  const labels={HK:t('中国香港','Hong Kong, China'),MO:t('中国澳门','Macao, China'),TW:t('中国台湾','Taiwan, China')}
  return new Map(countries.map(c=>[c,labels[c]||names.of(c)]).sort((a,b)=>a[1].localeCompare(b[1],locale())))
}
export const methods=()=>({wechat:t('微信','WeChat'),telegram:'Telegram',phone:t('电话','Phone')})
const patterns={
  wechat:/^[A-Za-z][A-Za-z0-9_-]{5,19}$/,
  telegram:/^@?[A-Za-z][A-Za-z0-9_]{4,31}$/,
  phone:/^\+?[0-9][0-9 ()-]{4,22}[0-9]$/,
}
export const listingAsset='USD'
export const assetLabel=()=>t('账户 USD','Account USD')
export const fiatLabel=f=>f==='CNY'?t('人民币 (CNY)','Chinese yuan (CNY)'):t('美元 (USD)','US dollars (USD)')
const now=()=>Math.floor(Date.now()/1000)
const day=86400
const lifetime=3*day
const domain={v:1,network:'nni-main',cluster:'nni-cluster-1'}
const idPattern=/^[0-9a-f]{32}$/
const invalid=()=>Error(t('请刷新并重新核对发布信息','Refresh and check the listing again.'))

// Quantity and price have eight decimal places each. Round once to fiat cents.
export function total(quantity,price){
  for(const n of [quantity,price]){
    if(typeof n!=='string'||!/^[1-9]\d{0,18}$/.test(n)||BigInt(n)>9223372036854775807n)throw invalid()
  }
  const cents=(BigInt(quantity)*BigInt(price)+50000000000000n)/100000000000000n
  if(cents<1n)throw Error(t('总额至少为 0.01','The total must be at least 0.01.'))
  if(cents>9223372036854775807n)throw Error(t('总额过大，请减少数量或单价','Reduce the quantity or price.'))
  return String(cents/100n)+'.'+String(cents%100n).padStart(2,'0')
}
export function priceQuote(value,unitPrice){
  const quantity=units(value),price=units(unitPrice)
  return {quantity,price,sum:total(quantity,price)}
}
export function placeFields({country,province='',city='',district=''},filter=false){
  const result={country,province:province.trim(),city:city.trim(),district:district.trim()}
  if(!country && !filter)throw Error(t('请先选择国家或地区','Choose a country or region first.'))
  if(!country && (result.province||result.city||result.district))throw Error(t('请先选择国家或地区','Choose a country or region first.'))
  if(country && !countries.includes(country))throw invalid()
  if(!result.city && !filter)throw Error(t('请填写见面城市','Enter the city where you can meet.'))
  for(const v of [result.province,result.city,result.district]){
    if(v && (!/^[\p{L}\p{M}\p{N} .’'()（）·-]{1,48}$/u.test(v) || !/[\p{L}\p{N}]/u.test(v)))
      throw Error(t('请只填写地名，不要填写详细地址','Enter place names only. Leave out street addresses.'))
  }
  return result
}
// Only recognized administrative names may leave the location picker. Never copy a
// street, house number, coordinates or the complete geocoder response into the draft.
export function areaSuggestion(result){
  const country=typeof result?.country==='string'?result.country.toUpperCase():''
  if(result?.status!=='ok'||!countries.includes(country))return null
  function name(value){
    if(typeof value!=='string' || !/\p{L}/u.test(value))return ''
    try{return placeFields({country,city:value.trim().normalize('NFC')}).city}catch{return ''}
  }
  const province=name(result.province)
  let city=name(result.city)
  if(!city && country==='CN' && /^(北京|上海|天津|重庆)市?$|^(Beijing|Shanghai|Tianjin|Chongqing)$/i.test(province))city=province
  if(!city && country==='CN'){
    const prefecture=name(result.county)
    if(prefecture.endsWith('市'))city=prefecture
  }
  return {country,province,city,district:''}
}

function checkSummary(p){
  if(!['sell','buy'].includes(p.side)||p.asset!==listingAsset||!['USD','CNY'].includes(p.fiat))throw invalid()
  const region=placeFields(p)
  total(p.quantity,p.price)
  return {side:p.side,asset:p.asset,fiat:p.fiat,...region,quantity:p.quantity,price:p.price}
}
function fields(p){
  const summary=checkSummary(p)
  if(!Object.hasOwn(patterns,p.method)||typeof p.contact!=='string'||p.contact.length>80||!patterns[p.method].test(p.contact))
    throw Error(t('请检查联系方式和所选的类型','Check your contact details and contact type.'))
  return {...summary,method:p.method,contact:p.contact}
}
export function sellCapacity(reply,owner){
  if(!owner || reply?.owner!==owner)throw invalid()
  const entry=reply[listingAsset]
  for(const n of [entry?.available_units,entry?.listed_units]){
    if(typeof n!=='string' || !/^(0|[1-9]\d{0,18})$/.test(n) || BigInt(n)>9223372036854775807n)throw invalid()
  }
  return {pub:owner,available:entry.available_units,listed:entry.listed_units}
}
export function sellLimit(funds,owner,value){
  if(!owner || funds?.pub!==owner || !funds.available)
    return t('请刷新可出售数量','Refresh the available quantity.')
  if(funds.available==='0')return assetLabel()+t(' 暂无可出售余额。',' has no remaining balance to sell.')
  try{
    if(value.trim() && BigInt(units(value))>BigInt(funds.available))
      return t('最多还能出售 ','You can sell up to ')+amount(funds.available)+' '+listingAsset
  }catch(e){return e.message}
  return ''
}
export function draft(input,owner,funds){
  const {quantity,price}=priceQuote(input.value,input.unitPrice)
  const data=fields({...input,quantity,price,contact:input.contact.trim()})
  if(data.side==='sell'){
    const problem=sellLimit(funds,owner,input.value)
    if(problem)throw Error(problem)
  }
  return {owner:address(owner),...data}
}
function expiry(p){
  if(!Number.isSafeInteger(p.at)||p.at<0||!Number.isSafeInteger(p.at+lifetime))throw invalid()
  // A listing signed before the three-day option has a one-day disclosure.
  const expires=Object.hasOwn(p,'expires')?p.expires:p.at+day
  if(expires!==p.at+day && expires!==p.at+lifetime)throw invalid()
  return expires
}
export function checkListing(p){
  if(!p || typeof p.id!=='string' || !idPattern.test(p.id) || address(p.owner)!==p.owner)throw invalid()
  return {id:p.id,owner:p.owner,at:p.at,expires:expiry(p),...checkSummary(p)}
}
export function assertLive(p,ts=now()){
  if(p.at>ts+300 || ts>=expiry(p))throw Error(t('信息已过期，请刷新','Listing expired. Refresh the list.'))
}
export function signListing(operation,listing,secret,at=now()){
  if(!['publish','withdraw'].includes(operation))throw invalid()
  const owner=address(listing.owner)
  const key=hexToBytes(secret)
  if(bytesToHex(base58.decode(owner).slice(0,33))!==bytesToHex(k1.getPublicKey(key)))throw invalid()
  const id=operation==='publish'?crypto.randomUUID().replaceAll('-',''):listing.id
  if(typeof id!=='string'||!idPattern.test(id))throw invalid()
  const data={action:'nni_c2c_'+operation,...domain,owner,id,at,...(operation==='publish'?{expires:at+lifetime,...fields(listing)}:{})}
  const payload=JSON.stringify(data)
  return {payload,signature:bytesToHex(k1.sign(utf8ToBytes(payload),key))}
}
export function verifyListing(summary,{payload,signature},ts=now()){
  const p=JSON.parse(payload)
  if(p.action!=='nni_c2c_publish'||p.v!==domain.v||p.network!==domain.network||p.cluster!==domain.cluster||
      JSON.stringify(checkListing(p))!==JSON.stringify(checkListing(summary)) ||
      typeof signature!=='string'||!/^[a-f0-9]{128}$/.test(signature)||
      !k1.verify(hexToBytes(signature),utf8ToBytes(payload),base58.decode(p.owner).slice(0,33),{lowS:false}))throw invalid()
  assertLive(p,ts)
  return {...checkListing(p),...fields(p)}
}
export function transferDraft(p,owner,recipient){
  assertLive(p)
  if(p.asset!==listingAsset)throw invalid()
  if((p.side==='sell')!==(owner===p.owner))throw invalid()
  const to=address(recipient)
  if(to===owner || (p.side==='buy' && to!==p.owner))throw invalid()
  return {type:'transfer',pub:owner,to,asset:p.asset,value:amount(p.quantity),memo:''}
}
