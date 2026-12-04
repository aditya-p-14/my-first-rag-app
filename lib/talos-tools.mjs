import {executeCalculator} from '../public/talos-calculator.mjs'
import {products,accessories,destinations} from '../public/talos-catalog.mjs'
import {compatibleParts} from '../public/talos-parts.mjs'
const plain = x => !!x && Object.getPrototypeOf(x) === Object.prototype
const definitions = new Map()
function register(id, permission, validate, run, output){
  definitions.set(id,{permission,validate,run,output})
}
for(const id of ['annual_savings','payback','drone_recommendation']){
  register(id,'public',plain, x=>executeCalculator(id,x),plain)
}
register('product_lookup','public',x=>plain(x)&&(!x.model||typeof x.model==='string'),
  x=>products.filter(p=>!x.model||p.id===x.model),Array.isArray)
register('compatibility','public',x=>plain(x)&&typeof x.model==='string'&&
  (x.query===undefined || (typeof x.query==='string' && x.query.length<=2000)),
  x=>x.query===undefined ? (Object.hasOwn(accessories,x.model)?[accessories[x.model]]:[]) : compatibleParts(x.model,x.query),Array.isArray)
register('navigation','public',x=>plain(x)&&Object.hasOwn(destinations,x.key),x=>destinations[x.key],x=>typeof x==='string')
register('hybrid_retrieval','owner',x=>plain(x)&&typeof x.question==='string'&&x.question.length<=1000,
  (x,c)=>c.retrieve(c.authorization,x.question,x.vector),Array.isArray)
register('human_escalation','consent',x=>plain(x)&&['support','lead'].includes(x.kind)&&x.consent===true&&typeof x.email==='string',
  (x,c)=>{if(!c.offered?.includes(x.kind))throw Error('Form unavailable');return x},plain)
for(const id of ['zoho_lead','zoho_ticket','shopify_live','shopify_order','internet_search']){
  register(id,'unavailable',()=>false,null,()=>false)
}
export function toolManifest(){return [...definitions].map(([id,t])=>({id,access:t.permission}))}
export async function runTool(id,args,ctx={}){
  const tool=definitions.get(id)
  if(!tool?.run || (tool.permission==='owner' && !ctx.authorization)) throw Error('Tool unavailable')
  if(tool.permission==='consent' && ctx.consent!==true) throw Error('Consent required')
  if(!tool.validate(args)) throw Error('Invalid tool input')
  const result=await tool.run(args,ctx)
  if(!tool.output(result)) throw Error('Invalid tool result')
  return result
}
