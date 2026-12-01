// The exact radar/USB and spray-rate cases were previously used for tuning.
// Other reference labels are provisional unless checked against the source text.
export const cases=[
 ['T40 radar downlink communication exception III','radar downlink','Page 1'],
 ['T55 internal USB link abnormality','internal USB link','Pages 1–2'],
 ['my T20P sprays less than I set it to','inaccurate spray rate'],
 ['The T40 camera feed is black as soon as we unbox it','FPV Camera Screen Black'],
 ['My controller quits after I load a Terra job on a T40',"After a task created by the T40 and DJI Terra is imported into the remote controller, the DJI Agras app exits at startup and cannot be used. What can I do_.pdf"],
 ['The T100 display says there is more liquid than is actually in the tank',["Repair Solution for __T55_ Series & T100 Liquid Level Gauge Inaccuracy Issue.pdf", "_T70P_T100 liquid level gauge display is inaccurate__T70P_T100 shows inaccurate spray tank volume.pdf"]],
 ['How do I align the binocular cameras on an Agras?','Binocular Vision Calibration'],
 ['Where do I look up an RTK usage error code?','RTK Usage Error Code'],
 ['SmartFarm shows eight jobs for a field I flew ten times. Why are two missing?','historical operation records'],
 ['The time in the T40 flight logs is wrong','Flight Logs Time Error'],
 ['One of the T40 weight modules broke. Can it still weigh the payload?','weight modules'],
 ['Which motor speeds correspond to delivery pump flow rates?','Pump Rotation Speeds'],
 ['The T55 front radar shakes','Front Radar Wobble'],
 ['Where does the isolation plate go when the AC module is mounted?','isolation plate'],
 ['Should I change the gasket when replacing the propellers on a T20P?',"The gasket_rubber pad needs to be replaced if the T40&T20P propellers are replaced.pdf"],
 ['What should I check if a centrifugal motor shaft snaps on a T40?','centrifugal motor shaft'],
 ['The T55 generator refuses to recharge my flight battery','T55 Generator'],
 ['Does the generator-light guide cover my T50?','Generator Lights'],
 ['How do I renew a passport?',null],
 ['Where is my Shopify order tracking number?',null]
]
export async function compare(local,cloud){
 const results=[]
 for(const [question,title,loc] of cases){
  const baseline=local(question), hybrid=await cloud(question)
  if(!hybrid)throw Error('Sign in to the cloud index to run this comparison.')
  const titles=Array.isArray(title)?title:[title]
  function titleMatches(hit){
    if(!hit)return false
    const name=hit.name.toLowerCase()
    return titles.some(t=>t && (t.endsWith('.pdf')?name===t.toLowerCase():name.includes(t.toLowerCase())))
  }
  function extraCount(hits){
    if(!loc)return null
    return hits.slice(1).filter(({p})=>!titleMatches(p)||p.loc!==loc).length
  }
  function grade(hit){
   if(title===null)return !hit
   return titleMatches(hit)&&(!loc||hit.loc===loc)
  }
  results.push({question,expected:title||'No match',baseline:grade(baseline[0]?.p),hybrid:grade(hybrid[0]?.p),
   previouslyTuned:results.length<3,expectedCitation:loc||null,baselineUnneeded:extraCount(baseline),hybridUnneeded:extraCount(hybrid),
   baselineResults:baseline.map(h=>[h.p.name,h.p.loc]),hybridResults:hybrid.map(h=>[h.p.name,h.p.loc])})
 }
 return results
}
