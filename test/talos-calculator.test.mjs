import test from 'node:test'
import assert from 'node:assert/strict'
import {annualSavings,payback,recommend,executeCalculator} from '../public/talos-calculator.mjs'
test('annual savings and fuel reporting',()=>{const r=annualSavings({farmland:5000,passes:4,droneCost:3,currentCost:6.5,droneFuel:.1,currentFuel:.2,gasPrice:4,dieselPrice:4});assert.equal(r.acres,20000);assert.equal(r.savings,70000);assert.equal(r.fuelSavings,8000)})
const fixture={scenario:'producer',days:30,daily:100,packagePrice:10000,generator:0,platformProducer:0,platformService:5000,training:0,license:0,interestRate:0,acresCycle:10,fuelCycle:1,gasPrice:4,pickupProducer:0,pickupService:0,maintenance:0,insurance:0,wage:0,accommodation:0,aerialPrice:10,boomPrice:6.5,servicePrice:13}
test('payback uses positive margin and scenario startup',()=>{const r=payback(fixture);assert.equal(r.cost,.4);assert.equal(r.startup,10000);assert.ok(Math.abs(r.aerial.paybackDays-7840/9.6/100)<1e-9);assert.equal(payback({...fixture,scenario:'service'}).startup,15000);assert.equal(payback({...fixture,aerialPrice:0}).aerial.paybackDays,null)})
test('recommendation handles targets above a single drone’s rated output',()=>{assert.equal(recommend({crop:'row',field:40,daily:600}).recommended.model,'T100');assert.ok(recommend({crop:'specialty',field:40,daily:900}).recommended.units>1)})
test('rejects invalid inputs and unknown tools',()=>{assert.throws(()=>payback({...fixture,days:0}));assert.throws(()=>executeCalculator('unknown',{}));assert.throws(()=>recommend({crop:'row',field:-1,daily:100}))})

// Observed in the live Talos browser calculator on 2026-12-04.
const annual = {
  farmland: 5000, passes: 4, droneCost: .83, currentCost: 6.5,
  droneFuel: .023, currentFuel: .12, gasPrice: 3.9, dieselPrice: 5
}

test('live annual defaults and independent rounding of a small loss', () => {
  const r = annualSavings(annual)
  assert.deepEqual(Object.fromEntries(Object.entries(r).map(([key, value]) => [key, Math.round(value)])), {
    acres: 20000, drone: 16600, current: 130000, savings: 113400,
    droneFuel: 1794, currentFuel: 12000, fuelSavings: 10206
  })
  const loss = annualSavings({...annual, farmland: 101, passes: 1, droneCost: 6.505})
  assert.ok(loss.savings < 0)
  assert.deepEqual([loss.drone, loss.current, Math.abs(loss.savings)].map(Math.round), [657, 657, 1])
  const empty = annualSavings({...annual, farmland: 0})
  assert.ok(Object.values(empty).every(value => value === 0))
})

const livePayback = {
  ...fixture, days: 40, daily: 500, packagePrice: 39999, generator: 4999,
  platformProducer: 8000, platformService: 30000, training: 2000, license: 3100,
  interestRate: 5, fuelCycle: .23, gasPrice: 3, pickupProducer: 80, pickupService: 160,
  maintenance: 1500, insurance: 1300, wage: 200, accommodation: 350
}

test('live producer payback uses adjusted principal and full-precision margin', () => {
  const r = payback(livePayback)
  assert.equal(r.startup, 58098)
  assert.equal(r.cost.toFixed(2), '0.83')
  assert.deepEqual([r.aerial.paybackAcres, r.aerial.paybackDays, r.boom.paybackAcres, r.boom.paybackDays].map(Math.round), [5396, 11, 8729, 17])
  assert.equal(Math.round(payback({...livePayback, aerialPrice: 1}).aerial.paybackAcres), 298381)
})

test('live service defaults, shortened season, low margin and loss', () => {
  const input = {...livePayback, scenario:'service'}
  for (const [days, servicePrice, cost, acres, sprayDays] of [
    [40, 13, '2.47', 6786, 14],
    [20, 13, '2.81', 7012, 14],
    [40, 3, '2.47', 134635, 269],
    [40, 1, '2.47', null, null]
  ]) {
    const r = payback({...input, days, servicePrice})
    assert.equal(r.startup, 80098)
    assert.equal(r.cost.toFixed(2), cost)
    assert.deepEqual([r.service.paybackAcres, r.service.paybackDays].map(n => n === null ? null : Math.round(n)), [acres, sprayDays])
  }
})

test('live recommendation boundaries use both field size and throughput', () => {
  for (const [crop, field, daily, candidates] of [
    ['row', 50, 400, ['T50', 'T60X']],
    ['row', 19, 200, ['T25P']],
    ['row', 19, 201, ['T50', 'T60X']],
    ['specialty', 20, 450, ['T50', 'T60X']],
    ['specialty', 20, 451, ['T60X']],
    ['specialty', 79, 450, ['T50', 'T60X']],
    ['specialty', 80, 200, ['T60X']],
    ['row', 159, 560, ['T60X']],
    ['row', 159, 561, ['T100']],
    ['row', 160, 50, ['T100']],
    ['specialty', 0, 0, ['T25P']],
    ['specialty', 20.5, 450.9, ['T50', 'T60X']],
    ['row', 5000, 100000, ['T100']]
  ]) {
    assert.deepEqual(recommend({crop, field, daily}).candidates.map(candidate => candidate.model), candidates)
  }
})

test('embedded fleet estimate covers the entire submitted target', () => {
  const result = executeCalculator('drone_recommendation', {crop:'row', field:160, daily:7000})
  assert.equal(result.recommended.model, 'T100')
  assert.equal(result.recommended.units, 10)
})
