import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')

test('JavaScript can request approval but has no wallet export or signing entrypoint',()=>{
  for(const name of ['main','wallet','c2c','c2c-page']){
    assert.doesNotMatch(read('web/'+name+'.mjs'),/['"]unlock['"]|\bkeygen\(|\.sign\(|\.secret\b|importKey\(/)
  }
  assert.doesNotMatch(read('src/Main.java'),/getString\("secret"\)|"unlock"|unlockResult/)
  assert.doesNotMatch(read('src/Client.java'),/case "wallet":/)
  assert.match(read('web/main.mjs'),/walletAuthorize/)
  assert.match(read('web/c2c-page.mjs'),/walletAuthorize/)
})
