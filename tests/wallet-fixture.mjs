// Isolated comparison with the wallet format used before native signing.
import {address,checkIntent} from '../web/wallet.mjs'
import {listingPayload} from '../web/c2c.mjs'
import { t } from '../web/i18n.mjs'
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
export function importKey(value) {
  try {
    if (value.length>52) throw Error()
    const b=base58.decode(value)
    const secret=b.slice(0,-4)
    if(secret.length!==32 || !equalBytes(b.slice(-4),checksum(secret)) || !k1.utils.isValidSecretKey(secret)) throw Error()
    return {secret:bytesToHex(secret),pub:encode(k1.getPublicKey(secret))}
  } catch { throw Error(t('资产私钥格式或校验码有误','Invalid asset private key or checksum.')) }
}
export function signIntent(c,d,secret) {
  const p=checkIntent(c,d)
  const key=hexToBytes(secret)
  if(encode(k1.getPublicKey(key))!==address(d.pub)) throw Error(t('账户不匹配','Account mismatch.'))
  const signature=bytesToHex(k1.sign(utf8ToBytes(c.signing_payload),key))
  return {task_id:p.task_id,signature,...(d.type==='trade'?{quote_id:p.quote_id}:{transfer_id:p.transfer_id})}
}

export function signListing(operation,listing,secret,at){
  if(encode(k1.getPublicKey(hexToBytes(secret)))!==address(listing.owner))throw Error('account mismatch')
  const payload=listingPayload(operation,listing,at)
  return {payload,signature:signMessage(payload,secret)}
}
export function signMessage(payload,secret){
  return bytesToHex(k1.sign(utf8ToBytes(payload),hexToBytes(secret)))
}
