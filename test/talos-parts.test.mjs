import test from 'node:test'
import assert from 'node:assert/strict'
import {journey} from '../lib/talos-journeys.mjs'
import {toolManifest} from '../lib/talos-tools.mjs'
import {validReply} from '../public/talos-contract.mjs'

const aircraft = {id:'t60x',model:'T60X',name:'Talos T60X',tank:60,url:'https://talosdrones.com/products/talos-t60x'}

test('parts requests get no compatibility claim, parts link or catalog result',async()=>{
  for (const message of ['Will YPC.JPG.CS000028 fit T60X?', 'Find a replacement part', 'T100 orchard mist kit']) {
    const {reply}=await journey({message,locale:'en'},{intent:'parts'},{catalog:async()=>assert.fail('parts searched the catalog')})
    assert.equal(reply.intent,'navigation')
    assert.deepEqual(reply.citations,[])
    assert.ok(reply.components.every(c=>c.type==='link'&&c.key==='quote'))
  }
  assert.ok(!toolManifest().some(tool=>tool.id==='compatibility'))
})

test('comparison uses supplied aircraft and an empty approved catalog stays empty',async()=>{
  const input={message:'Compare sprayers',locale:'en'}
  const result=await journey(input,{}, {catalog:async()=>[aircraft]})
  assert.equal(validReply(result.reply),true)
  assert.deepEqual(result.reply.components[0],{type:'aircraft_comparison',aircraft:[aircraft]})
  const {reply}=await journey(input,{}, {catalog:async()=>[]})
  assert.match(reply.content,/No approved aircraft/)
  assert.ok(reply.components.every(c=>c.type==='link'&&c.key==='quote'))
})

test('named tank question uses the approved catalog and its listing',async()=>{
  const {reply}=await journey({message:'How big is the T60X tank?',locale:'en'}, {}, {catalog:async()=>[aircraft]})
  assert.equal(validReply(reply),true)
  assert.equal(reply.components[0].aircraft.tank,60)
  assert.equal(reply.citations[0].url,aircraft.url)
})
