import test from 'node:test'
import assert from 'node:assert/strict'
import {entriesToObject,requestId} from '../web/compat.mjs'
import {regionNames} from '../web/c2c.mjs'
import {setLanguage} from '../web/i18n.mjs'

test('WebView without display names can display local country labels and switch languages',()=>{
  const original=Intl.DisplayNames
  const fallback={'zh-CN':{CN:'中国'},'en-US':{CN:'China'}}
  try{
    Intl.DisplayNames=undefined
    setLanguage('zh')
    assert.equal(regionNames(fallback).get('CN'),'中国')
    assert.equal(regionNames(fallback).get('TW'),'中国台湾')
    setLanguage('en')
    assert.equal(regionNames(fallback).get('CN'),'China')
  }finally{Intl.DisplayNames=original;setLanguage('zh')}
})

test('older WebViews use own properties and secure random request identifiers',()=>{
  const entries=Object.fromEntries, original=Object.getOwnPropertyDescriptor(crypto,'randomUUID')
  try{
    Object.fromEntries=undefined
    const obj=entriesToObject([['a',1],['__proto__','data']])
    assert.equal(Object.getPrototypeOf(obj),Object.prototype)
    assert.equal(obj.__proto__,'data')
    assert.equal(obj.a,1)
    Object.defineProperty(crypto,'randomUUID',{configurable:true,value:undefined})
    const ids=new Set(Array.from({length:16},requestId))
    assert.equal(ids.size,16)
    for(const id of ids)assert.match(id,/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
  }finally{
    Object.fromEntries=entries
    if(original)Object.defineProperty(crypto,'randomUUID',original)
    else delete crypto.randomUUID
  }
})
