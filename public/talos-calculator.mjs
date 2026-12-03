// Reimplementation from the public Talos calculator's visible inputs.
// Financial formulas and illustrative defaults require Talos validation.
export const models=Object.freeze({T100:{daily:700},T60X:{daily:560},T50:{daily:450}})
export const baselines=Object.freeze({boom:6.5,aerial:10,custom:13})
function num(x,name,positive=false){if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>1e9||(positive&&x===0))throw Error('Invalid '+name);return x}
function read(x,keys){return Object.fromEntries(keys.map(k=>[k,num(x[k],k)]))}
export function annualSavings(x){
 const a=read(x,['farmland','passes','droneCost','currentCost','droneFuel','currentFuel','gasPrice','dieselPrice'])
 const acres=a.farmland*a.passes
 const drone=acres*a.droneCost,current=acres*a.currentCost,droneFuel=acres*a.droneFuel*a.gasPrice,currentFuel=acres*a.currentFuel*a.dieselPrice
 return {acres,drone,current,savings:current-drone,droneFuel,currentFuel,fuelSavings:currentFuel-droneFuel}
}
export function payback(x){
 if(!['producer','service'].includes(x.scenario))throw Error('Invalid scenario')
 const a=read(x,['packagePrice','generator','platformProducer','platformService','training','license','interestRate','fuelCycle','gasPrice','pickupProducer','pickupService','maintenance','insurance','wage','accommodation','aerialPrice','boomPrice','servicePrice'])
 const days=num(x.days,'days',true),daily=num(x.daily,'daily',true),cycle=num(x.acresCycle,'acresCycle',true)
 const service=x.scenario==='service',acres=days*daily
 const startup=a.packagePrice+a.generator+(service?a.platformService:a.platformProducer)+a.training+a.license
 const generatorFuel=a.fuelCycle/cycle*a.gasPrice
 const transport=(service?a.pickupService:a.pickupProducer)*a.gasPrice/daily
 const labor=(a.wage+(service?a.accommodation:0))/daily
 const overhead=(a.maintenance+a.insurance+startup*a.interestRate/100)/acres
 const cost=generatorFuel+transport+labor+overhead
 const compare=price=>{const margin=price-cost;return {margin,paybackAcres:margin>0?startup/margin:null,paybackDays:margin>0?startup/margin/daily:null,annualMargin:margin*acres}}
 return {startup,acres,cost,breakdown:{generatorFuel,transport,labor,overhead},aerial:compare(a.aerialPrice),boom:compare(a.boomPrice),service:compare(a.servicePrice)}
}
export function recommend(x){
 const field=num(x.field,'field',true),daily=num(x.daily,'daily',true)
 if(!['row','specialty'].includes(x.crop))throw Error('Invalid crop')
 // Illustrative derating only; no claim of matching Talos proprietary rules.
 const factor=(x.crop==='specialty'?0.55:1)*Math.min(1,0.65+0.35*field/40)
 const options=Object.entries(models).map(([model,m])=>({model,estimatedDaily:Math.floor(m.daily*factor),units:Math.ceil(daily/(m.daily*factor))})).sort((a,b)=>a.estimatedDaily-b.estimatedDaily)
 return {recommended:options.find(o=>o.estimatedDaily>=daily)??options.at(-1),options,estimated:true}
}
export function executeCalculator(tool,input){switch(tool){case 'annual_savings':return annualSavings(input);case 'payback':return payback(input);case 'drone_recommendation':return recommend(input);default:throw Error('Unknown calculator')}}
