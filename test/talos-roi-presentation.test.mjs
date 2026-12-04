import test from 'node:test'
import assert from 'node:assert/strict'
import {calculatorMetrics,modes,presetChanges} from '../public/talos-roi-presentation.mjs'
import {journey} from '../lib/talos-journeys.mjs'
import {validateTurn} from '../lib/talos-service.mjs'

function defaults(mode){
  return Object.fromEntries([...modes[mode].primary,...modes[mode].advanced].map(([key,,value])=>[key,value]))
}

async function embedded(mode,assumptions,locale='en'){
  const turn=validateTurn({requestId:'00000000-0000-4000-8000-000000000001',message:'Use my calculator assumptions',roi:{mode,assumptions},locale})
  return (await journey(turn)).reply.content
}

test('standalone and embedded annual savings agree on display dollars, including losses',async()=>{
  const annual=defaults('annual_savings')
  assert.equal(Object.fromEntries(calculatorMetrics('annual_savings',annual))['Annual savings'],'$113,400')
  assert.match(await embedded('annual_savings',annual),/\$113,400/)
  const loss={...annual,droneCost:6.505,farmland:101,passes:1}
  assert.equal(Object.fromEntries(calculatorMetrics('annual_savings',loss))['Annual cost increase'],'$1')
  assert.match(await embedded('annual_savings',loss),/cost increase of \$1/)
  assert.equal(calculatorMetrics('annual_savings',{...annual,method:'aerial'}).some(([name])=>name.includes('fuel')),false)
})

test('standalone and embedded producer and service payback agree, including a loss',async()=>{
  const producer=defaults('payback')
  const result=Object.fromEntries(calculatorMetrics('payback',producer))
  assert.equal(result['Operating cost / acre'],'$0.83')
  assert.equal(result['Boom sprayer payback acres'],'8,729')
  assert.equal(result['Boom sprayer payback spray days'],'17')
  assert.match(await embedded('payback',producer),/17 spray days/)
  const service={...producer,scenario:'service'}
  assert.equal(Object.fromEntries(calculatorMetrics('payback',service))['Commercial service payback spray days'],'14')
  assert.match(await embedded('payback',service,'es'),/14 días/)
  const loss={...service,servicePrice:0}
  assert.equal(Object.fromEntries(calculatorMetrics('payback',loss))['Commercial service payback spray days'],'N/A')
  assert.match(await embedded('payback',loss),/no positive payback/i)
})

test('standalone and embedded recommendation preserve both recommended models',async()=>{
  const input=defaults('drone_recommendation')
  assert.equal(Object.fromEntries(calculatorMetrics('drone_recommendation',input))['Suggested models'],'T50 or T60X')
  assert.match(await embedded('drone_recommendation',input),/1 × T50 or 1 × T60X/)
})

test('preset changes only overwrite dependent inputs',()=>{
  const x={model:'T50',crop:'specialty',method:'aerial'}
  assert.deepEqual(presetChanges('annual_savings','crop',x),{droneCost:2.3,droneFuel:.06,currentCost:16})
  assert.deepEqual(presetChanges('annual_savings','method',x),{currentCost:16})
  assert.deepEqual(presetChanges('payback','crop',x),{daily:150,acresCycle:3,fuelCycle:.18,aerialPrice:16,boomPrice:8})
  assert.deepEqual(presetChanges('payback','model',x),{daily:150,acresCycle:3,fuelCycle:.18,packagePrice:20335})
  assert.deepEqual(presetChanges('annual_savings','farmland',x),{})
})
