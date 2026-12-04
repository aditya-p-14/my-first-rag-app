// Evaluate private, human-reviewed fixtures against ranks from the designated retriever.
// node tools/evaluate-retrieval.mjs CASES.json RANKS.json
// Fixtures: [{id,question,sources:[{title,page}]}]. Empty sources expects no match.
// Ranks: [{id,candidates:[{title,page}]}]. Keep both inputs in the private workspace.
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'

function exactSource(source){
  return source && typeof source.title==='string' && source.title.trim().length>0 &&
    typeof source.page==='string' && source.page.trim().length>0
}
export function evaluateRetrieval(cases,ranks){
  if(!Array.isArray(cases)||!cases.length||!Array.isArray(ranks))throw Error('Expected fixtures and ranked results')
  const byId=new Map(ranks.map(r=>[r.id,r.candidates]))
  if(byId.size!==ranks.length||new Set(cases.map(c=>c.id)).size!==cases.length||cases.length!==ranks.length)throw Error('Fixtures and ranks must map one-to-one')
  const rows=cases.map(test=>{
    const hits=byId.get(test.id)
    if(typeof test.id!=='string'||!Array.isArray(hits)||!hits.every(exactSource)||!Array.isArray(test.sources)||!test.sources.every(exactSource))throw Error('Missing or invalid case '+test.id)
    const rank=hits.findIndex(hit=>test.sources.some(s=>s.title===hit.title&&s.page===hit.page))+1
    const negative=test.sources.length===0
    return {id:test.id,expected:negative?'empty':'source',count:hits.length,rank:rank||null,pass:negative?hits.length===0:rank===1}
  })
  const expected=rows.filter(r=>r.expected==='source'),negative=rows.filter(r=>r.expected==='empty')
  return {top1:{pass:expected.filter(r=>r.rank===1).length,total:expected.length},inCandidates:{pass:expected.filter(r=>r.rank).length,total:expected.length},negativeNoHits:{pass:negative.filter(r=>r.pass).length,total:negative.length},rows}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try {
    const [cases,ranks]=await Promise.all(process.argv.slice(2,4).map(async path=>JSON.parse(await readFile(path,'utf8'))))
    const report=evaluateRetrieval(cases,ranks)
    console.log(JSON.stringify(report,null,2))
    process.exitCode=report.rows.every(row=>row.pass)?0:1
  }catch(error){console.error(error.message);process.exitCode=2}
}
