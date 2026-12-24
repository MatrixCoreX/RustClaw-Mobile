// Stream disposable fixtures directly to the JVM. Do not store wallet data in artifacts.
import {backup,generateWallet,signMessage,signListing} from './wallet-fixture.mjs'
const self=generateWallet(),other=generateWallet()
const now=Math.floor(Date.now()/1000)
const common={schema_version:2,server_identity:'nni-server-v1',authorization_mode:'asset_owner',
  authorization_epoch:null,device_pubkey:null,expires_at_unix:now+60,nonce:'2'.repeat(32)}
const transfer=JSON.stringify({...common,action:'nni_asset_transfer',asset:'USD',
  from_asset_owner_pubkey:self.pub,to_asset_owner_pubkey:other.pub,amount_units:'100000001',
  task_id:'nni-asset-transfer-'+'1'.repeat(32),transfer_id:'asset-transfer-'+'2'.repeat(32),memo:'测试'})
const trade=JSON.stringify({...common,action:'nni_bancor_trade',asset_owner_pubkey:self.pub,
  task_id:'nni-bancor-trade-'+'2'.repeat(32),quote_id:'quote-'+'3'.repeat(32),quoted_market_version:1,
  market_id:'aic-usd-v1',execution_policy:'current_reserves_with_min_output',max_fee_bps:50,
  side:'buy',input_units:'100000000',quoted_fee_units:'500000',quoted_output_units:'123450',min_output_units:'123000'})
const publish=signListing('publish',{owner:self.pub,side:'sell',asset:'USD',fiat:'CNY',country:'CN',
  province:'浙江省',city:'杭州市',district:'',quantity:'500000000',price:'712000000',method:'wechat',
  contact:'example_test'},self.secret,now)
const remove=signListing('withdraw',JSON.parse(publish.payload),self.secret,now)
function signed(payload){return {payload,signature:signMessage(payload,self.secret)}}
process.stdout.write(JSON.stringify({pub:self.pub,key:backup(self.secret),now,other:other.pub,
  transfer:signed(transfer),trade:signed(trade),publish,remove}))
