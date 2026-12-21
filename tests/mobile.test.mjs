import test from 'node:test'
import assert from 'node:assert/strict'
import {createECDH,createHash} from 'node:crypto'
import {base58} from '@scure/base'
import {address,publicAddress,generateWallet,deviceFormats,backup,importKey,units} from '../web/wallet.mjs'
import {locale,setLanguage,t} from '../web/i18n.mjs'
import {paymentState} from '../web/funds.mjs'
import {createBoard,pulsePhase} from '../web/pulse.mjs'

test('K1 display prefix round trips without changing NNI addresses or exposing private keys',()=>{
  const {pub,secret}=generateWallet()
  const printed=publicAddress(pub)
  assert.equal(printed,'PUB_K1_'+pub)
  assert.equal(publicAddress(printed),printed)
  assert.equal(address(' '+printed+'\n'),pub)
  assert.equal(address(pub),pub)
  for(const invalid of ['PUB_K1_'+printed,'PUB_R1_'+pub,'PUB_K1_'+backup(secret),printed.slice(0,-1)+'0',null]){
    assert.throws(()=>address(invalid))
  }
  assert.throws(()=>importKey(printed))
})
test('device point matches Android P-256, NNI compressed Base58 and tagged R1 checksum',()=>{
  const key=createECDH('prime256v1')
  const raw=key.generateKeys('hex','uncompressed').slice(2)
  const point=key.getPublicKey(null,'compressed')
  const check=createHash('ripemd160').update(point).update('R1').digest().subarray(0,4)
  const keys=deviceFormats(raw)
  assert.equal(keys.r1,'PUB_R1_'+base58.encode(Buffer.concat([point,check])))
  assert.equal(keys.compact,base58.encode(point))
  assert.equal(keys.raw,raw)
  for(const value of Object.values(keys))assert.throws(()=>address(value))
  for(const bad of ['',raw.slice(1),'00'.repeat(64),'04'+raw])assert.throws(()=>deviceFormats(bad))
})
test('English hints and validation keep units exact and fall back to Chinese',()=>{
  const args={owner:'a',pub:'a',side:'sell',funds:{pub:'a',AIC:'100000001'},value:'1.00000002'}
  try{
    setLanguage('en')
    assert.equal(locale(),'en-US')
    assert.equal(t('资产','Assets'),'Assets')
    assert.match(paymentState(args).hint,/balance is too low/)
    assert.equal(paymentState(args).display,'1.00000001 AIC')
    assert.throws(()=>units('-3'),/decimal/)
    assert.throws(()=>address('PUB_R1_bad'),/cannot receive/)
    setLanguage('other')
    assert.equal(locale(),'zh-CN')
    assert.match(paymentState(args).hint,/余额不足/)
  }finally{setLanguage('zh')}
})
test('stopped, unconfirmed, failed, expired and ineligible heartbeats cannot light the active board',()=>{
  const current={active:true,eligible:true,confirmed:true,time:100,next:402}
  assert.equal(pulsePhase(current,401),'active')
  assert.equal(pulsePhase({...current,confirmed:undefined},401),'active')
  assert.equal(pulsePhase({...current,active:false},102),'idle')
  assert.equal(pulsePhase(current,432),'pending')
  assert.equal(pulsePhase({active:true},102),'pending')
  assert.equal(pulsePhase({...current,confirmed:false},103),'pending')
  assert.equal(pulsePhase({...current,eligible:false},103),'pending')
})
test('mobile heartbeat tiles match desktop count and timing without random reflows',()=>{
  const times=[]
  createBoard({ownerDocument:{createElement:()=>({style:{}})},append:el=>times.push(parseFloat(el.style.animationDuration))})
  assert.equal(times.length,32)
  assert.equal(new Set(times).size,32)
  assert(times.every(v=>v>=1.1 && v<=3))
})
