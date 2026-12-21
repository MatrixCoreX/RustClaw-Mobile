import { secp256k1 as k1 } from '@noble/curves/secp256k1.js'
import { ripemd160 } from '@noble/hashes/legacy.js'
import { bytesToHex, hexToBytes, concatBytes, utf8ToBytes } from '@noble/hashes/utils.js'
import { base58 } from '@scure/base'

const equalBytes=(a,b)=>a.length===b.length && a.every((x,i)=>x===b[i])
const checksum = bytes => ripemd160(concatBytes(bytes,utf8ToBytes('K1'))).slice(0,4)
const encode = bytes => base58.encode(concatBytes(bytes,checksum(bytes)))
export function generateWallet() {
  const { secretKey, publicKey } = k1.keygen()
  return {secret:bytesToHex(secretKey),pub:encode(publicKey)}
}
export const backup = secret => encode(hexToBytes(secret))
export function address(value) {
  try {
    if(value.length<48 || value.length>52) throw Error()
    const decoded = base58.decode(value)
    const bytes = decoded.slice(0,-4)
    if(bytes.length!==33 || !equalBytes(decoded.slice(-4),checksum(bytes)) || !k1.utils.isValidPublicKey(bytes)) throw Error()
    return value
  } catch { throw Error('请检查资产公钥，不能填写私钥') }
}
export function importKey(value) {
  try {
    if (value.length>52) throw Error()
    const b=base58.decode(value)
    const secret=b.slice(0,-4)
    if(secret.length!==32 || !equalBytes(b.slice(-4),checksum(secret)) || !k1.utils.isValidSecretKey(secret)) throw Error()
    return {secret:bytesToHex(secret),pub:encode(k1.getPublicKey(secret))}
  } catch { throw Error('资产私钥格式或校验码有误') }
}
export function units(v) {
  const m=/^(\d{1,11})(?:\.(\d{1,8}))?$/.exec(v.trim())
  if(!m) throw Error('请输入金额，最多 8 位小数')
  const n=BigInt(m[1]+(m[2]||'').padEnd(8,'0'))
  if(n<=0n || n>9223372036854775807n) throw Error('金额超出范围')
  return n.toString()
}
export function amount(n) {
  const s=BigInt(n).toString().padStart(9,'0')
  return (s.slice(0,-8)+'.'+s.slice(-8)).replace(/\.?0+$/,'')
}
export function checkIntent(challenge, draft, now=Math.floor(Date.now()/1000)) {
  const bad=()=>{throw Error('交易信息不匹配或已过期，请重新获取')}
  const p=JSON.parse(challenge.signing_payload)
  if(JSON.stringify(p)!==challenge.signing_payload || p.schema_version!==2 || p.server_identity!=='nni-server-v1' ||
     p.authorization_mode!=='asset_owner' || !p.task_id || p.task_id!==challenge.task_id ||
     !Number.isSafeInteger(p.expires_at_unix) || p.expires_at_unix<=now || p.expires_at_unix>now+600 ||
     !/^[0-9a-f]{32}$/.test(p.nonce)) bad()
  if(draft.type==='transfer') {
    if(p.action!=='nni_asset_transfer' || p.from_asset_owner_pubkey!==address(draft.pub) ||
       p.to_asset_owner_pubkey!==address(draft.to) || draft.to===draft.pub || p.asset!==draft.asset ||
       !['AIC','USD'].includes(p.asset) || p.amount_units!==units(draft.value) ||
       p.memo!==draft.memo || !p.transfer_id || p.transfer_id!==challenge.transfer_id) bad()
  } else {
    if(draft.type!=='trade' || p.action!=='nni_bancor_trade' || !p.quote_id || p.quote_id!==challenge.quote_id ||
       p.asset_owner_pubkey!==address(draft.pub) || p.market_id!=='aic-usd-v1' ||
       p.execution_policy!=='current_reserves_with_min_output' || !['buy','sell'].includes(p.side) ||
       p.side!==draft.side || p.input_units!==units(draft.value) || !Number.isInteger(p.max_fee_bps) ||
       p.max_fee_bps!==draft.fee || p.max_fee_bps<0 || p.max_fee_bps>10000 ||
       BigInt(p.quoted_fee_units)<0n || BigInt(p.quoted_fee_units)>BigInt(p.input_units) ||
       BigInt(p.min_output_units)<1n || BigInt(p.min_output_units)<BigInt(draft.minimum) ||
       BigInt(p.min_output_units)<BigInt(p.quoted_output_units)*995n/1000n ||
       BigInt(p.min_output_units)>BigInt(p.quoted_output_units)) bad()
  }
  return p
}
export function signIntent(c,d,secret) {
  const p=checkIntent(c,d)
  const key=hexToBytes(secret)
  if(encode(k1.getPublicKey(key))!==d.pub) throw Error('账户不匹配')
  const signature=bytesToHex(k1.sign(utf8ToBytes(c.signing_payload),key))
  return {task_id:p.task_id,signature,...(d.type==='trade'?{quote_id:p.quote_id}:{transfer_id:p.transfer_id})}
}
