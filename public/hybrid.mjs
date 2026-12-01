export function windowsFor(chunk) {
  const words = chunk.text.trim().split(/\s+/)
  const pieces = []
  for (let i = 0; i < words.length; i += 74) {
    pieces.push({ ...chunk, excerpt: words.slice(i, i + 96).join(' ') })
    if (i + 96 >= words.length) break
  }
  return pieces
}

const models = s => [...s.toLowerCase().matchAll(/\bt[- ]?(\d{2,3}p?)\b/g)].map(m=>m[1])
export function rerank(rows, question, lexicalSearch, prepare) {
  const requested = models(question)
  const eligible = rows.filter(row => {
    const tags = models(row.name.replaceAll('_',' '))
    return !requested.length || !tags.length || requested.some(model => tags.includes(model))
  })
  const unique = new Map()
  for (const row of eligible) {
    const key = JSON.stringify([row.id,row.loc,row.text])
    if (!unique.has(key)) unique.set(key,row)
  }
  const candidates = [...unique.values()]
  const passages = candidates.flatMap(row=>prepare({id:row.id,name:row.name,chunks:[row]}))
  const lexical = lexicalSearch(passages,question)
  const best = lexical[0]?.score || 1
  const documentScores=new Map()
  for(const row of candidates)documentScores.set(row.id,Math.max(row.similarity,documentScores.get(row.id)??-1))
  const leaders=[...documentScores.entries()].sort((a,b)=>b[1]-a[1])
  const clearLeader=leaders.length>1 && leaders[0][1]>=0.26 && leaders[0][1]-leaders[1][1]>=0.055
  const ranked = candidates.map(row=>{
    const match = lexical.find(hit=>hit.p.id===row.id && hit.p.loc===row.loc && hit.p.text===row.text)
    const lexicalQuality = match ? match.score/best : 0
    const semantic = Math.max(0,row.similarity)
    const score = lexicalQuality*0.46 + semantic*0.44 + Math.min(1,row.score*15.5)*0.10
    return {p:row,score,eligible:Boolean(match)||semantic>=0.45||(clearLeader && row.id===leaders[0][0] && semantic>=leaders[0][1]-0.01)}
  }).filter(hit=>hit.eligible).sort((a,b)=>b.score-a.score)
  const pages = new Set()
  return ranked.filter(hit=>{
    const key=JSON.stringify([hit.p.id,hit.p.loc])
    if(pages.has(key)||hit.score<ranked[0].score*0.65)return false
    pages.add(key)
    return true
  }).slice(0,3)
}

let loader
export async function embed(inputs) {
  if(!loader)loader=(async()=>{
    const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js')
    env.allowLocalModels=false
    env.backends.onnx.wasm.numThreads=1
    return pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2',{device:'wasm',dtype:'q8'})
  })().catch(error=>{loader=null;throw error})
  const output=await (await loader)(inputs,{pooling:'mean',normalize:true})
  try{return output.tolist()}finally{output.dispose?.()}
}
