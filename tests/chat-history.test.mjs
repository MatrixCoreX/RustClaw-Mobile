import {test} from 'node:test'
import assert from 'node:assert/strict'
import {markTurns,modelHistory,withoutMessage} from '../web/chat-history.mjs'
const pair=(q,local=false)=>[{role:'user',content:q,local},{role:'assistant',content:q+'!',local}]
test('old chats keep correct pairs after single deletion, reload and further deletion',()=>{
  const items=markTurns([...pair('a'),...pair('b'),...pair('c'),...pair('read',true)])
  const first=withoutMessage(items,items[1],false)
  assert.equal(first[0].content,'a')
  const saved=markTurns(JSON.parse(JSON.stringify(withoutMessage(first,first[1],false))))
  assert.deepEqual(modelHistory(saved).map(x=>x.content),['c','c!'])
  assert.equal(withoutMessage(saved,saved[0],true)[0].content,'b!')
  assert.deepEqual(modelHistory(withoutMessage(saved,saved[3],true)),[])
})
