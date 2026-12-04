// Reimplementation from the public Talos calculator's visible inputs.
// Calculator behavior inferred from the public Talos calculator.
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
 const labor=service?(a.wage+a.accommodation)/daily:0
 const overhead=(a.maintenance+a.insurance+startup*a.interestRate/100)/acres
 const cost=generatorFuel+transport+labor+overhead
 // Changing the package price in Talos affects payback principal by 78.4%.
 const paybackPrincipal=startup-a.packagePrice*0.216
 const compare=price=>{
  const margin=price-cost
  const paybackAcres=margin>0?paybackPrincipal/margin:null
  return {margin,paybackAcres,paybackDays:paybackAcres===null?null:paybackAcres/daily,annualMargin:margin*acres}
 }
 return {startup,acres,cost,breakdown:{generatorFuel,transport,labor,overhead},aerial:compare(a.aerialPrice),boom:compare(a.boomPrice),service:compare(a.servicePrice)}
}
export function recommend(x){
 const field=Math.min(400,Math.max(1,Math.trunc(num(x.field,'field'))))
 const requestedDaily=num(x.daily,'daily')
 const daily=Math.min(800,Math.max(50,Math.trunc(requestedDaily)))
 if(!['row','specialty'].includes(x.crop))throw Error('Invalid crop')
 const fieldTier=field<20?0:field<80?1:field<160?2:3
 const dailyTier=daily<=200?0:daily<=450?1:daily<=560?2:3
 const tier=Math.max(fieldTier,dailyTier)
 const capacities={T25P:200,T50:models.T50.daily,T60X:models.T60X.daily,T100:models.T100.daily}
 const options=Object.entries(capacities).map(([model,estimatedDaily])=>({
  // Core chat also accepts throughput beyond the public form's 800-acre cap.
  model,estimatedDaily,units:Math.max(1,Math.ceil(requestedDaily/estimatedDaily))
 }))
 const candidates=[options[tier]]
 if(tier===1)candidates.push(options[2])
 return {recommended:candidates[0],candidates,options,estimated:true}
}
export function executeCalculator(tool,input){switch(tool){case 'annual_savings':return annualSavings(input);case 'payback':return payback(input);case 'drone_recommendation':return recommend(input);default:throw Error('Unknown calculator')}}
