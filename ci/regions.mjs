// Supply localized country labels even when the phone's ICU lacks Intl.DisplayNames.
import {writeFileSync} from 'node:fs'
import {countries} from '../web/c2c.mjs'
const labels={}
for(const locale of ['zh-CN','en-US']){
  const names=new Intl.DisplayNames([locale],{type:'region'})
  labels[locale]=Object.fromEntries(countries.map(code=>[code,names.of(code)]))
}
writeFileSync('out/region-labels.json',JSON.stringify(labels))
