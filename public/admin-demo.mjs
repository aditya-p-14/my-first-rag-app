// Fictional operational examples. This module has no credentials or network access.
export function sampleOverview(){
  const topics=[['support','T55 controller reports a link warning','Which firmware version is installed?'],['sales','Compare spray tanks for our orchard','The T50 has a 40 L tank and the T100 has a 100 L tank.'],['roi','Estimate savings for 800 acres','Enter your current cost per acre and number of passes.'],['parts','Can you confirm this pump part number?','Please share the aircraft model and the part number.']]
  const turns=[]
  for(let day=0;day<7;day++)for(let i=0;i<[6,9,5,12,7,11,8][day];i++){
    const [intent,question,answer]=topics[(day+i)%4],date=new Date();date.setUTCDate(date.getUTCDate()-day);date.setUTCHours(0,0,0,0)
    turns.push({created:date.toISOString(),intent,question,answer,charged:6600,metrics:{durationMs:380+i*72,gap:intent==='support',route:'deterministic',tools:[],evidence:intent==='sales'?1:0}})
  }
  return {turns,capMicros:25000000,confirmedMicros:8460000,committedMicros:8900000,modelEnabled:false,alerts:[],controls:{},tools:[{id:'hybrid_retrieval',access:'owner'},{id:'annual_savings',access:'public'},{id:'zoho_lead',access:'unavailable'}],events:[{created:new Date().toISOString(),kind:'retrieval_evaluation',details:{passed:18,total:20}}],handoffs:[{rid:'sample-1',sid:'sample',kind:'support',status:'queued',email:'operator@example.org',context:{model:'T55',error:'Controller link warning'}},{rid:'sample-2',sid:'sample',kind:'lead',status:'in_review',email:'grower@example.org',context:{requirements:{acreage:800,crop:'almonds'}}}]}
}
