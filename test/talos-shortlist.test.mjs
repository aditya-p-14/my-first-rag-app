import test from 'node:test'
import assert from 'node:assert/strict'
import {products} from '../public/talos-catalog.mjs'
import {validReply} from '../public/talos-contract.mjs'
import {journey} from '../lib/talos-journeys.mjs'
import {shortlist,collectSalesNumbers} from '../lib/talos-shortlist.mjs'

const requirements = {acreage:'1,200',crop:'corn',passes:'4',budget:'$25k',operation:'refill sites'}
test('acreage, frequency and an explicit pass window narrow the single-aircraft shortlist', async () => {
  const first=await journey({message:'I want to buy a drone for 1,200 acres of corn, 4 passes, $25k',locale:'en'})
  const {reply,state}=await journey({message:'finish in 2 days per pass',locale:'en'},first.state)
  assert.ok(validReply(reply))
  assert.equal(state.requirements.acreage,'1,200')
  assert.match(reply.content,/4,800 acres per year/)
  assert.match(reply.content,/600 acres\/day/)
  assert.deepEqual(reply.components.filter(c=>c.type==='product').map(c=>c.id), ['T100'])
  assert.ok(reply.citations.some(c=>c.key==='roi'))
  assert.match(reply.content,/package prices are unavailable/)
})
test('explicit daily acreage never overwrites farm acreage', () => {
  const values={...requirements}
  collectSalesNumbers('cover 650 acres per day',values)
  assert.equal(values.acreage,requirements.acreage)
  assert.deepEqual(shortlist(products,values).options.map(p=>p.id),['T100'])
})
test('price reference never implies a ready-to-fly quote or excludes an unknown-price model', () => {
  const values={...requirements,budget:''}
  collectSalesNumbers('my budget is $10k–$15k',values)
  const r=shortlist(products,values)
  assert.equal(r.options.length,2)
  assert.match(r.content,/\$15,000 budget is below the T50 reference MSRP of \$17,999/)
  assert.match(r.content,/quote including batteries and chargers/)
  collectSalesNumbers('between $10k and $25k',values)
  assert.match(shortlist(products,values).content,/\$25,000 budget is at or above/)
  for (const budget of ['at least $8k','$8k+','around $10k','unknown']) {
    const v={...requirements,budget}
    collectSalesNumbers(budget,v)
    assert.doesNotMatch(shortlist(products,v).content,/budget is below|budget is at or above/)
  }
})
test('missing days do not imply capacity and unknown model preferences are never substituted', () => {
  assert.equal(shortlist(products,requirements).usedRates,false)
  assert.equal(shortlist(products,requirements,'T25P').options.length,0)
  assert.equal(shortlist(products,{...requirements,operation:'900 acres/day'}).options.length,0)
  assert.equal(shortlist(products,{...requirements,operation:'minimum 60 L'}).options[0].id,'T100')
})
test('application frequency changes the capacity shortlist for a fixed seasonal window', () => {
  const values={...requirements}
  collectSalesNumbers('8 spray days per year',values)
  assert.deepEqual(shortlist(products,values).options.map(p=>p.id), ['T100'])
  assert.deepEqual(shortlist(products,{...values,passes:'2'}).options.map(p=>p.id), ['T50','T100'])
})
test('sprayer shortlist excludes enterprise drones and unverified tank capacities',async()=>{
 const known={id:'sprayer',name:'Verified sprayer',tank:40,model:'T50',url:'https://talosdrones.com/products/fixture'};
 const enterprise={...known,id:'enterprise',name:'Inspection drone',tank:null,model:null};
 const unknown={...known,id:'unknown',tank:'40'};
 assert.deepEqual(shortlist([enterprise,unknown,known],requirements).options.map(p=>p.id),['sprayer']);
 const {reply}=await journey({message:'Compare sprayers',locale:'en'}, {},{catalog:async()=>[enterprise,known]});
 assert.deepEqual(reply.components.find(c=>c.type==='aircraft_comparison').aircraft.map(p=>p.id),['sprayer']);
 const empty=await journey({message:'Compare sprayers',locale:'en'}, {},{catalog:async()=>[enterprise]});
 assert.ok(!empty.reply.components.some(c=>c.type==='aircraft_comparison'));assert.match(empty.reply.content,/verified spray tank/);
});
