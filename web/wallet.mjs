import { t } from './i18n.mjs'
import { p256 } from '@noble/curves/nist.js'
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
// Only the display form is prefixed. NNI and signed challenges use bare K1.
export const publicAddress=value=>'PUB_K1_'+address(value)
export function deviceFormats(raw){
  if(!/^[0-9a-f]{128}$/.test(raw))throw Error(t('设备公钥格式有误','Invalid device public key.'))
  const point=p256.Point.fromBytes(hexToBytes('04'+raw)).toBytes(true)
  // Desktop NNI displays the 33-byte compressed point directly in Base58.
  return {compact:base58.encode(point),raw}
}
function isDeviceKey(value){
  if(/^[0-9a-f]{128}$/i.test(value))return p256.utils.isValidPublicKey(hexToBytes('04'+value))
  if(!/^[1-9A-HJ-NP-Za-km-z]{44,45}$/.test(value))return false
  const point=base58.decode(value)
  return point.length===33 && p256.utils.isValidPublicKey(point)
}
export function address(value) {
  if(typeof value==='string' && isDeviceKey(value.trim()))
    throw Error(t('设备公钥不能收款，请填写资产公钥','Device keys cannot receive funds. Enter an asset public key.'))
  try {
    value=value.trim().replace(/^PUB_K1_/,'')
    if(value.length<48 || value.length>52) throw Error()
    const decoded = base58.decode(value)
    const bytes = decoded.slice(0,-4)
    if(bytes.length!==33 || !equalBytes(decoded.slice(-4),checksum(bytes)) || !k1.utils.isValidPublicKey(bytes)) throw Error()
    return value
  } catch { throw Error(t('请检查资产公钥，不能填写私钥','Check the asset public key. Do not enter a private key.')) }
}
export function importKey(value) {
  try {
    if (value.length>52) throw Error()
    const b=base58.decode(value)
    const secret=b.slice(0,-4)
    if(secret.length!==32 || !equalBytes(b.slice(-4),checksum(secret)) || !k1.utils.isValidSecretKey(secret)) throw Error()
    return {secret:bytesToHex(secret),pub:encode(k1.getPublicKey(secret))}
  } catch { throw Error(t('资产私钥格式或校验码有误','Invalid asset private key or checksum.')) }
}
export function units(v) {
  const m=/^(\d{1,11})(?:\.(\d{1,8}))?$/.exec(v.trim())
  if(!m) throw Error(t('请输入金额，最多 8 位小数','Enter an amount with up to 8 decimal places.'))
  const n=BigInt(m[1]+(m[2]||'').padEnd(8,'0'))
  if(n<=0n || n>9223372036854775807n) throw Error(t('金额超出范围','Amount is out of range.'))
  return n.toString()
}
export function amount(n) {
  const s=BigInt(n).toString().padStart(9,'0')
  return (s.slice(0,-8)+'.'+s.slice(-8)).replace(/\.?0+$/,'')
}
export function checkIntent(challenge, draft, now=Math.floor(Date.now()/1000)) {
  const bad=()=>{throw Error(t('交易信息不匹配或已过期，请重新获取','Transaction details changed or expired. Request a new confirmation.'))}
  const p=JSON.parse(challenge.signing_payload)
  if(JSON.stringify(p)!==challenge.signing_payload || p.schema_version!==2 || p.server_identity!=='nni-server-v1' ||
     p.authorization_mode!=='asset_owner' || !p.task_id || p.task_id!==challenge.task_id ||
     !Number.isSafeInteger(p.expires_at_unix) || p.expires_at_unix<=now || p.expires_at_unix>now+600 ||
     !/^[0-9a-f]{32}$/.test(p.nonce)) bad()
  if(draft.type==='transfer') {
    if(p.action!=='nni_asset_transfer' || p.from_asset_owner_pubkey!==address(draft.pub) ||
       p.to_asset_owner_pubkey!==address(draft.to) || address(draft.to)===address(draft.pub) || p.asset!==draft.asset ||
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
  if(encode(k1.getPublicKey(key))!==address(d.pub)) throw Error(t('账户不匹配','Account mismatch.'))
  const signature=bytesToHex(k1.sign(utf8ToBytes(c.signing_payload),key))
  return {task_id:p.task_id,signature,...(d.type==='trade'?{quote_id:p.quote_id}:{transfer_id:p.transfer_id})}
}
