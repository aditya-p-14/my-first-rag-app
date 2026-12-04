import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {journey,readBooks} from '../lib/talos-journeys.mjs'

const fixture={id:'example-a',model:'T55',firmware:'1.2',error:'internal USB link abnormality',
  aliases:['onboard USB connection drops','E-105'],
  title:'Reviewed example',source:'support',steps:[{text:'Record the sample label.',firstPage:1,lastPage:2},
    {text:'Record the sample timestamp.',firstPage:3}]}
const send=(message,books=[fixture],state={})=>journey({message,requestId:randomUUID()},state,
  {books:readBooks(JSON.stringify(books))})

test('public chat matches a reviewed paraphrase and reordered warning after model and firmware checks',async()=>{
  for(const question of ['T55 onboard USB connection drops','On my T55 the USB link has an internal abnormality','My T55 reports E-105']){
    let turn=await send(question)
    assert.match(turn.reply.content,/firmware/)
    turn=await send('1.2',[fixture],turn.state)
    assert.deepEqual(turn.reply.components[0].items,['Record the sample label.'])
    assert.equal(turn.reply.citations[0].label,'Reviewed example, pp. 1–2')
    turn=await send('I already tried that',[fixture],turn.state)
    assert.match(turn.reply.content,/already tried/)
    turn=await send('Still seeing the internal USB link abnormality',[fixture],turn.state)
    assert.deepEqual(turn.reply.components[0].items,['Record the sample timestamp.'])
    assert.equal(turn.reply.citations[0].label,'Reviewed example, p. 3')
  }
})

test('ambiguous matches offer review with no procedure regardless of playbook order',async()=>{
  const alternative={...fixture,id:'example-b',steps:['Different example.']}
  for(const books of [[fixture,alternative],[alternative,fixture]]){
    const turn=await send('My T55 reports E-105, firmware 1.2',books)
    assert.match(turn.reply.content,/more than one/i)
    assert.deepEqual(turn.reply.citations,[])
    assert.equal(turn.state.escalation,'offered')
  }
})

test('unknown warning, partial alias, negated symptom, wrong firmware or conflicting model cannot select a step',async()=>{
  for(const query of ['My T55 reports an onboard USB issue, firmware 1.2','My T55 reports a different error, firmware 1.2',
    'My T55 reports no internal USB link abnormality, firmware 1.2','My T55 reports E-105, firmware 2.0',
    'My T55 reports E-105 on a T40, firmware 1.2','My T40 reports E-105, firmware 1.2']){
    const turn=await send(query)
    assert.deepEqual(turn.reply.citations,[],query)
    assert.equal(turn.state.escalation,'offered',query)
  }
  assert.throws(()=>readBooks(JSON.stringify([{...fixture,aliases:['error']}])))
})
