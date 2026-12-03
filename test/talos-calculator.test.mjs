import test from 'node:test'
import assert from 'node:assert/strict'
import {annualSavings,payback,recommend,executeCalculator} from '../public/talos-calculator.mjs'
test('annual savings and fuel reporting',()=>{const r=annualSavings({farmland:5000,passes:4,droneCost:3,currentCost:6.5,droneFuel:.1,currentFuel:.2,gasPrice:4,dieselPrice:4});assert.equal(r.acres,20000);assert.equal(r.savings,70000);assert.equal(r.fuelSavings,8000)})
const fixture={scenario:'producer',days:30,daily:100,packagePrice:10000,generator:0,platformProducer:0,platformService:5000,training:0,license:0,interestRate:0,acresCycle:10,fuelCycle:1,gasPrice:4,pickupProducer:0,pickupService:0,maintenance:0,insurance:0,wage:0,accommodation:0,aerialPrice:10,boomPrice:6.5,servicePrice:13}
test('payback uses positive margin and scenario startup',()=>{const r=payback(fixture);assert.equal(r.cost,.4);assert.equal(r.startup,10000);assert.ok(Math.abs(r.aerial.paybackDays-10000/9.6/100)<1e-9);assert.equal(payback({...fixture,scenario:'service'}).startup,15000);assert.equal(payback({...fixture,aerialPrice:0}).aerial.paybackDays,null)})
test('recommendation derates specialty crop and handles multiple drones',()=>{assert.equal(recommend({crop:'row',field:40,daily:600}).recommended.model,'T100');assert.ok(recommend({crop:'specialty',field:40,daily:900}).recommended.units>1)})
test('rejects invalid inputs and unknown tools',()=>{assert.throws(()=>payback({...fixture,days:0}));assert.throws(()=>executeCalculator('unknown',{}));assert.throws(()=>recommend({crop:'row',field:-1,daily:100}))})
