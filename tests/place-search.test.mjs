import test from 'node:test'
import assert from 'node:assert/strict'
import {suggestions} from '../web/place-search.mjs'
import {regionNames} from '../web/c2c.mjs'
import {setLanguage} from '../web/i18n.mjs'

const places={
  CN:{'浙江省':{'杭州市':['西湖区','余杭区'],'宁波市':['江北区']},'江西省':{'南昌市':['西湖区']}},
  HK:{'':{'香港':['灣仔區']}},
  TW:{'':{'臺北市':['大安區']}},
  US:{California:{'San Francisco':[]}}
}
const lookup=(country,key,text,province='',city='')=>suggestions(places,regionNames(),{country,province,city},key,text)
test('country codes rank first and characters in display labels do not exclude them',()=>{
  for(const language of ['zh','en']){
    setLanguage(language)
    for(const code of ['HK','MO','TW','US','CN'])
      assert.deepEqual(lookup('','country',code.toLowerCase()).map(v=>v.fields.country),[code])
  }
  setLanguage('zh')
  assert.equal(lookup('','country','臺灣')[0].fields.country,'TW')
})
test('suggestions narrow by parent, distinguish duplicate districts and can supply missing parents',()=>{
  assert.deepEqual(lookup('CN','province','浙')[0].fields,{province:'浙江省'})
  assert.deepEqual(lookup('CN','city','杭')[0].fields,{province:'浙江省',city:'杭州市'})
  assert.equal(lookup('CN','district','西湖').length,2)
  assert.equal(lookup('CN','district','西','浙江省','杭州市').length,1)
  assert.equal(lookup('CN','district','西','浙江省','宁波市').length,0)
  assert.equal(lookup('CN','district','西湖','','南昌')[0].fields.province,'江西省')
  assert.equal(lookup('HK','district','湾仔')[0].fields.city,'香港')
  assert.equal(lookup('TW','district','大安','','台北')[0].fields.city,'臺北市')
  assert.equal(lookup('US','city','san fran')[0].fields.province,'California')
  assert.equal(lookup('XX','city','unknown').length,0)
})
