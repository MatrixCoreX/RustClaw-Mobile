import {generateWallet, backup, importKey, signIntent} from './wallet-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {address, units, amount, checkIntent} from '../web/wallet.mjs'
import {secp256k1} from '@noble/curves/secp256k1.js'
import {base58} from '@scure/base'
const w=generateWallet(), dest=generateWallet().pub
test('wallet roundtrip and key separation',()=>{
  assert.equal(address(w.pub),w.pub)
  assert.deepEqual(importKey(backup(w.secret)),w)
  assert.throws(()=>address(backup(w.secret)))
  assert.throws(()=>importKey(w.pub))
})
test('lossless amounts',()=>{
  for (const v of ['10','0.00000001','92233720368.54775807']) assert.equal(amount(units(v)),v)
  for (const v of ['1e5','-6.1','0','0.000000001','92233720368.54775808']) assert.throws(()=>units(v))
})
const common={schema_version:2,server_identity:'nni-server-v1',authorization_mode:'asset_owner',task_id:'task',expires_at_unix:Math.floor(Date.now()/1000)+30,nonce:'ab'.repeat(16)}
function challenge(p){return {task_id:'task',quote_id:'q',transfer_id:'t',signing_payload:JSON.stringify({...common,...p})}}
test('sign only the requested transfer',()=>{
  const d={type:'transfer',pub:w.pub,to:dest,asset:'AIC',value:'1',memo:'测试'}
  const p={action:'nni_asset_transfer',from_asset_owner_pubkey:w.pub,to_asset_owner_pubkey:dest,amount_units:units('1'),memo:'测试',asset:'AIC',transfer_id:'t'}
  const c=challenge(p)
  const result=signIntent(c,d,w.secret)
  assert(secp256k1.verify(Buffer.from(result.signature,'hex'),Buffer.from(c.signing_payload),base58.decode(w.pub).slice(0,33)))
  for (const change of [{to_asset_owner_pubkey:w.pub},{amount_units:'1'},{memo:''},{asset:'USD'},{expires_at_unix:1},{action:'bind_asset_owner'}]) assert.throws(()=>checkIntent(challenge({...p,...change}),d))
})
test('quote and slippage cannot be silently changed',()=>{
  const d={type:'trade',pub:w.pub,value:'10',side:'buy',fee:50,minimum:'995'}
  const p={action:'nni_bancor_trade',quote_id:'q',market_id:'aic-usd-v1',execution_policy:'current_reserves_with_min_output',
    side:'buy',asset_owner_pubkey:w.pub,input_units:units('10'),max_fee_bps:50,quoted_fee_units:'5000000',quoted_output_units:'1000',min_output_units:'995'}
  assert.equal(signIntent(challenge(p),d,w.secret).quote_id,'q')
  for(const change of [{side:'sell'},{max_fee_bps:90},{min_output_units:'994'},{quote_id:'y'}]) assert.throws(()=>checkIntent(challenge({...p,...change}),d))
})

import {containsBackup} from '../web/wallet.mjs'
test('backup text is blocked inside chats but public keys are allowed',()=>{
  const key=backup(w.secret)
  assert.equal(containsBackup('请检查 '+key+'。'),true)
  assert.equal(containsBackup('a\n'+key+'\nexample'),true)
  assert.equal(containsBackup(w.pub),false)
  assert.equal(containsBackup('PUB_K1_'+w.pub),false)
})
