import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {createDemoChat} from '../public/talos-demo.mjs'

const turn=(message,extra={})=>({message,requestId:randomUUID(),locale:'en',...extra})
test('isolated demo exercises sales, multi-page support and outcomes without storage',async()=>{
  const send=createDemoChat()
  assert.equal((await send(turn('Compare sprayers'))).components[0].type,'comparison')
  const first=await send(turn('My T55 reports a sample display warning, firmware 1.2'))
  assert.match(first.citations[0].label,/Synthetic example.*pp. 1–2/)
  const key=first.components.find(c=>c.type==='checklist').key
  const second=await send(turn('Still happening',{outcome:'persists',diagnosticKey:key}))
  assert.match(second.citations[0].label,/p. 3$/)
  await assert.rejects(send(turn('Resolved',{outcome:'resolved',diagnosticKey:key})))
  await assert.rejects(createDemoChat()(turn('Still happening',{outcome:'persists',diagnosticKey:key})))
  const escalated=await send(turn('human technician'))
  assert.equal(escalated.components.some(c=>c.type==='form'),false)
  await assert.rejects(send(turn('Submit',{handoff:{kind:'support'}})))
})
test('demo uses the real ROI calculator to recompute submitted values',async()=>{
  const send=createDemoChat()
  assert.ok((await send(turn('Estimate ROI'))).components.some(c=>c.type==='calculator'))
  const roi={mode:'annual_savings',assumptions:{farmland:100,passes:2,droneCost:4,currentCost:8,droneFuel:0,currentFuel:0,gasPrice:0,dieselPrice:0}}
  const result=await send(turn('Use my assumptions',{roi}))
  assert.equal(result.intent,'roi')
  assert.match(result.content,/800/)
})
