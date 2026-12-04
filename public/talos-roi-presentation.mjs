import {baselines,executeCalculator} from './talos-calculator.mjs'
// Presets observed in the Talos public calculator. Dollar values are editable modeling assumptions.
const cropChoices={row:'Row crops',specialty:'Specialty crops'};
const modelChoices={T100:'DJI AGRAS T100',T60X:'Talos T60X',T50:'DJI AGRAS T50'};
const annualPresets={
 row:{T100:[.83,.023],T60X:[1.17,.033],T50:[1.49,.036]},
 specialty:{T100:[1.20,.029],T60X:[1.70,.042],T50:[2.30,.06]}
};
const paybackPresets={
 T100:{packagePrice:39999,fuelCycle:.23,row:[500,10],specialty:[300,8]},
 T60X:{packagePrice:28190,fuelCycle:.23,row:[375,7],specialty:[225,5]},
 T50:{packagePrice:20335,fuelCycle:.18,row:[260,5],specialty:[150,3]}
};
export const modes={
annual_savings:{title:'Annual operating cost savings',primary:[
  ['crop','Crop type','row',cropChoices],
  ['model','Drone model','T100',modelChoices],
  ['method','Current method','boom',{boom:'Owned boom sprayer',aerial:'Manned aerial service',custom:'Custom service'}],
  ['farmland','Farmland (acres)',5000],
  ['passes','Spray applications per year',4]
 ],advanced:[
  ['droneCost','Drone operating cost ($/acre)',.83],
  ['currentCost','Current method ($/acre)',6.5],
  ['droneFuel','Drone generator fuel (gal/acre)',.023],
  ['currentFuel','Current method fuel (gal/acre)',.12],
  ['gasPrice','Gasoline ($/gal)',3.9],
  ['dieselPrice','Diesel ($/gal)',5]
 ]},
payback:{title:'Investment payback',primary:[
  ['model','Drone model','T100',modelChoices],
  ['crop','Crop type','row',cropChoices],
  ['scenario','Usage scenario','producer',{producer:'Producer',service:'Commercial service'}],
  ['days','Spray days per year',40],
  ['daily','Acres per day',500]
 ],advanced:[
  ['packagePrice','Drone package ($)',39999],
  ['generator','Generator ($)',4999],
  ['platformProducer','Producer platform ($)',8000],
  ['platformService','Service platform ($)',30000],
  ['training','Training ($)',2000],
  ['license','FAA certification ($)',3100],
  ['interestRate','Capital interest (%)',5],
  ['acresCycle','Acres per battery cycle',10],
  ['fuelCycle','Generator fuel (gal/cycle)',.23],
  ['gasPrice','Gasoline ($/gal)',3],
  ['pickupProducer','Producer pickup fuel (gal/day)',80],
  ['pickupService','Service pickup fuel (gal/day)',160],
  ['maintenance','Maintenance ($/year)',1500],
  ['insurance','Insurance ($/year)',1300],
  ['wage','Field assistant ($/day)',200],
  ['accommodation','Team accommodation ($/day)',350],
  ['aerialPrice','Manned aerial ($/acre)',10],
  ['boomPrice','Boom sprayer ($/acre)',6.5],
  ['servicePrice','Service revenue ($/acre)',13]
 ]},
drone_recommendation:{title:'Drone model recommendation',primary:[
  ['crop','Crop type','row',{row:'Row crops',specialty:'Specialty crops'}],
  ['field','Typical field size (acres)',50],
  ['daily','Target acres per day',400]
 ],advanced:[]}};
export function presetChanges(mode,changed,values){
  const {model,crop,method}=values
  const updates={}
  if(mode==='annual_savings'){
    if(changed==='model'||changed==='crop'){
      const [cost,fuel]=annualPresets[crop][model]
      Object.assign(updates,{droneCost:cost,droneFuel:fuel})
    }
    if(changed==='method'||changed==='crop'){
      updates.currentCost=crop==='specialty'?{boom:8,aerial:16,custom:20}[method]:baselines[method]
    }
  }
  if(mode==='payback'&&(changed==='model'||changed==='crop')){
    const preset=paybackPresets[model]
    const [daily,acresCycle]=preset[crop]
    Object.assign(updates,{daily,acresCycle,fuelCycle:preset.fuelCycle})
    if(changed==='model')updates.packagePrice=preset.packagePrice
    if(changed==='crop')Object.assign(updates,{aerialPrice:crop==='specialty'?16:10,boomPrice:crop==='specialty'?8:6.5})
  }
  return updates
}

const wholeDollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0})
const perAcre=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
const count=new Intl.NumberFormat('en-US',{maximumFractionDigits:2})
const period=value=>value===null?'N/A':count.format(Math.round(value))

export function calculatorMetrics(mode,x){
  const r=executeCalculator(mode,x)
  if(mode==='annual_savings'){
    const rows=[
      ['Annual sprayed acres',count.format(r.acres)],
      ['Drone annual cost',wholeDollars.format(r.drone)],
      ['Current annual cost',wholeDollars.format(r.current)],
      [r.savings<0?'Annual cost increase':'Annual savings',wholeDollars.format(Math.abs(r.savings))]
    ]
    if(x.method==='boom')rows.push(
      ['Drone fuel',wholeDollars.format(r.droneFuel)],
      ['Current fuel',wholeDollars.format(r.currentFuel)],
      [r.fuelSavings<0?'Fuel cost increase':'Fuel savings',wholeDollars.format(Math.abs(r.fuelSavings))]
    )
    return rows
  }
  if(mode==='payback'){
    const rows=[['Fixed startup investment',wholeDollars.format(r.startup)],['Operating cost / acre',perAcre.format(r.cost)],['Annual sprayed acres',count.format(r.acres)]]
    if(x.scenario==='service')rows.push(['Service price / acre',perAcre.format(x.servicePrice)])
    const comparisons=x.scenario==='service'?[['service','Commercial service']]:[['aerial','Manned aerial'],['boom','Boom sprayer']]
    for(const [key,label] of comparisons){
      const c=r[key]
      const marginLabel=x.scenario==='service'?' profit / acre':' savings / acre'
      rows.push(
        [label+marginLabel,perAcre.format(c.margin)],
        [label+' payback acres',period(c.paybackAcres)],
        [label+' payback spray days',period(c.paybackDays)],
        [label+' annual margin',wholeDollars.format(c.annualMargin)]
      )
    }
    return rows
  }
  const rows=[['Suggested models',r.candidates.map(c=>c.model).join(' or ')],['Estimated units for '+r.recommended.model,count.format(r.recommended.units)]]
  for(const c of r.candidates)rows.push([c.model+' typical acres/day',count.format(c.estimatedDaily)])
  return rows
}
