import test from 'node:test'
import assert from 'node:assert/strict'
import {journey} from '../lib/talos-journeys.mjs'
import {validReply} from '../public/talos-contract.mjs'
import {destinations} from '../public/talos-catalog.mjs'
const send=(message,state={})=>journey({message,locale:'en'},state)
test('SKU and aircraft return the corresponding source link including lower case input',async()=>{
  for(const [sku,key] of [['YPC.JPG.CS000030','t60xTank60'], ['YPC.JPG.CS000028','t60xTank50'], ['YPC.JPG.ZS005227','t60xTankFilter']]){
    const {reply}=await send('Will '+sku.toLowerCase()+' fit my T60X?')
    assert.ok(validReply(reply))
    assert.equal(reply.intent,'parts')
    assert.equal(reply.citations[0].key,key)
    assert.equal(reply.components[0].key,key)
    assert.ok(destinations[key].includes('/products/talos-t60x-'))
  }
})
test('exact name matches require model context and disambiguate tank variants',async()=>{
  let turn=await send('I need a replacement spray tank for my T60X')
  assert.match(turn.reply.content,/50 L or 60 L/)
  assert.deepEqual(turn.reply.citations,[])
  turn=await send('60 liters',turn.state)
  assert.equal(turn.reply.citations[0].key,'t60xTank60')
  assert.equal((await send('T60X spray tank filter')).reply.citations[0].key,'t60xTankFilter')
  assert.deepEqual((await send('replacement 50 L spray tank')).reply.citations,[])
})
test('unknown, conflicting or unrelated requests cannot inherit a compatibility claim',async()=>{
  for(const msg of ['compatible battery accessory for T100','T100 orchard mist kit battery','Does YPC.JPG.CS000028 fit T50?', 'Is YPC.JPG.CS000028 compatible with T60X and T50?', 'T60X replacement tank filter cover', 'T60X replacement YPC.JPG.CS000028A','T60X replacement spray tank 80L','T60X replacement battery YPC.JPG.CS000028','T60X 60L spray tank YPC.JPG.CS000028']){
    const {reply}=await send(msg)
    assert.deepEqual(reply.citations,[],msg)
    assert.ok(!reply.components.some(c=>c.key==='T100'||c.key?.startsWith('t60x')),msg)
  }
  assert.equal((await send('T100 orchard mist kit')).reply.citations[0].key,'T100')
  assert.equal((await send('YPC.JPG.CS000030')).reply.citations[0].key,'t60xTank60')
})
