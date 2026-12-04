import {alphaEnvironment} from './talos-alpha.mjs'
import {createHash,createHmac} from 'node:crypto'
import {validateChat} from './chat-core.mjs'
import {journey,readBooks} from './talos-journeys.mjs'
import {approvedFacts,candidates,publicFact,selector} from './talos-provider.mjs'
import {executeCalculator} from '../public/talos-calculator.mjs'
import {toolManifest} from './talos-tools.mjs'
import {validAircraft,validReply} from '../public/talos-contract.mjs'
import {projectUrl,publishableKey} from '../public/cloud-config.mjs'

const fail=(status,message)=>{throw Object.assign(Error(message),{status})}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
function identity(value,secret){return createHmac('sha256',secret).update(value).digest('hex')}
export function validateTurn(body){
  const {message}=validateChat({message:body?.message})
  if(!uuid.test(body.requestId)||!['en','es',undefined].includes(body.locale)) fail(400,'Invalid turn')
  if(body.outcome&&!['resolved','persists','unable'].includes(body.outcome)) fail(400,'Invalid outcome')
  const data={message,locale:body.locale||'en',requestId:body.requestId,outcome:body.outcome||null}
  if(data.outcome && (typeof body.diagnosticKey!=='string'||body.diagnosticKey.length>200)) fail(400,'Invalid diagnostic step')
  if(data.outcome)data.diagnosticKey=body.diagnosticKey
  if(body.roi){
    const {mode,assumptions}=body.roi
    if(!['annual_savings','payback','drone_recommendation'].includes(mode)||!assumptions||Object.getPrototypeOf(assumptions)!==Object.prototype||
      Object.keys(assumptions).length>32||!Object.entries(assumptions).every(([k,v])=>/^[a-z][A-Za-z]{0,31}$/.test(k)&&
        (Number.isFinite(v)||(typeof v==='string'&&v.length<=20)))) fail(400,'Invalid assumptions')
    executeCalculator(mode,assumptions)
    data.roi={mode,assumptions}
  }
  if([data.roi,body.handoff,data.outcome].filter(Boolean).length>1)fail(400,'Choose one action')
  if(body.handoff){
    const {email,kind,consent,attachment}=body.handoff
    if(consent!==true||!['lead','support'].includes(kind)||typeof email!=='string'||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400,'Invalid consent or contact')
    data.handoff={kind,email,consent:true}
    if(body.handoff.crmConsent!==undefined && typeof body.handoff.crmConsent!=='boolean') fail(400,'Invalid CRM consent')
    if(body.handoff.crmConsent===true) data.handoff.crmConsent=true
    if(attachment){
      const {type,data:encoded}=attachment
      if(typeof encoded!=='string'||encoded.length>350000||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail(400,'Invalid attachment')
      const bytes=Buffer.from(encoded,'base64'), signatures={'image/png':'89504e470d0a1a0a','image/jpeg':'ffd8ff','application/pdf':'255044462d'}
      if(!Object.hasOwn(signatures,type)||bytes.length>262144||!bytes.subarray(0,8).toString('hex').startsWith(signatures[type])||bytes.toString('base64')!==encoded) fail(400,'Unsupported attachment')
      data.handoff.attachment={type,data:encoded}
    }
  }
  return data
}
export function dependencies(rawEnv=process.env,fetchImpl=fetch){
  const env=alphaEnvironment(rawEnv)
  const url=env.TALOS_SUPABASE_URL||projectUrl
  const serviceKey=env.TALOS_SERVICE_KEY||env.TALOS_SUPABASE_SERVICE_ROLE_KEY
  const authKey=env.TALOS_PUBLISHABLE_KEY||env.TALOS_SUPABASE_PUBLISHABLE_KEY||publishableKey
  async function databaseCall(name,body){
    if(!serviceKey) fail(503,'Platform database unavailable')
    const headers={apikey:serviceKey,'Content-Type':'application/json'}
    if(!serviceKey.startsWith('sb_secret_')) headers.Authorization='Bearer '+serviceKey
    const result=await fetchImpl(new URL('/rest/v1/rpc/'+name,url),{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000),
      headers,body:JSON.stringify(body)})
    if(!result.ok) fail(503,'Platform database unavailable')
    return result.json()
  }
  const rpc=(op,args)=>op==='begin'?databaseCall('talos_chat_begin',{args}):databaseCall('talos_core_rpc',{op,args})
  async function catalog(){
    try {
      const rows=await databaseCall('talos_approved_aircraft_catalog',{})
      return Array.isArray(rows)?rows.filter(validAircraft).map(({id,name,url,tank,model})=>({id,name,url,tank,model:typeof model==='string'?model.toUpperCase():null})):[]
    } catch {
      return []
    }
  }
  async function user(auth){
    if(!auth) return null
    if(typeof auth!=='string'||!/^Bearer [\w.~-]{1,8192}$/i.test(auth)) fail(401,'Invalid authentication')
    const result=await fetchImpl(new URL('/auth/v1/user',url),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000),headers:{Authorization:auth,apikey:authKey}})
    if(!result.ok) fail(401,'Sign in required')
    const {id}=await result.json()
    if(typeof id!=='string'||!id) fail(401,'Sign in required')
    return id
  }
  return {rpc,user,catalog,env,fetchImpl}
}
function transport(req,res,env){
  res.setHeader('Cache-Control','private, no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(env.TALOS_CORE_ENABLED!=='true') fail(404,'Preview disabled')
  if(req.method!=='POST'){res.setHeader('Allow','POST');fail(405,'POST required')}
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||'')) fail(415,'JSON required')
  if(Buffer.byteLength(JSON.stringify(req.body)||'')>360000) fail(413,'Request too large')
}
const errors={limited:429,pending:409,conflict:409,denied:403}
export function createCoreHandler(deps){
  const {env,rpc,user}=deps
  return async(req,res)=>{
    try{
      transport(req,res,env)
      const token=req.headers['x-talos-session'], secret=env.TALOS_SESSION_SECRET
      if(!secret||secret.length<32) fail(503,'Platform configuration unavailable')
      if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)) fail(401,'Invalid conversation key')
      const sid=identity(token,secret), uid=await user(req.headers.authorization)
      const principal=uid?identity('user:'+uid,secret):sid
      if(req.body?.op==='resume')return res.status(200).json(await rpc('resume',{sid,principal}))
      if(req.body?.feedback!==undefined){
        if(!uuid.test(req.body.requestId)||![-1,1].includes(req.body.feedback)) fail(400,'Invalid feedback')
        const result=await rpc('feedback',{sid,principal,rid:req.body.requestId,value:req.body.feedback})
        return res.status(result.ok?200:404).json({ok:result.ok})
      }
      let input
      try{input=validateTurn(req.body)}catch{fail(400,'Invalid chat request')}
      const keys={sid,principal,rid:input.requestId}
      const network=identity(String(env.VERCEL==='1'?req.headers['x-vercel-forwarded-for']||'unknown':req.socket?.remoteAddress||'local'),secret)
      const started=Date.now(), configuredBooks=readBooks(env.TALOS_APPROVED_PLAYBOOKS)
      const begin=await rpc('begin',{...keys,network,question:input.message,form:input.handoff?.kind,diagnosticKey:input.outcome?req.body.diagnosticKey:undefined,fingerprint:createHash('sha256').update(JSON.stringify(input)).digest('hex')})
      if(begin.status==='paused') fail(503,'Talos chat is temporarily paused. Please contact Talos support.');
      if(begin.status==='replay') return res.status(200).json(begin.reply)
      if(begin.status!=='ok') fail(errors[begin.status]||503,begin.status==='limited'?'Please try again later':'Conversation unavailable or already processing')
      const books=begin.controls?.playbook_lookup===false?[]:configuredBooks.concat(readBooks(JSON.stringify(begin.publishedBooks??[])))
      const streaming=req.headers.accept==='application/x-ndjson' && typeof res.write==='function'
      if(streaming){
        res.setHeader('Content-Type','application/x-ndjson; charset=utf-8')
        res.write(JSON.stringify({type:'status',phase:'processing'})+'\n')
      }
      const {reply,state}=await journey(input,begin.state,{user:uid,books,controls:begin.controls||{},catalog:deps.catalog})
      let fact,charge=begin.held?null:0
      const metrics={route:'deterministic',tools:state.tools}
      if(reply.intent==='general' && !state.tools.includes('product_lookup')){
        fact=deps.catalog?undefined:publicFact(input.message)
        const choices=candidates(input.message,approvedFacts(env.TALOS_PUBLIC_FACTS).filter(choice=>!deps.catalog||!choice.key))
        if(!fact && choices.length===1) fact=choices[0]
        if(!fact && choices.length>1 && begin.controls?.model_selection!==false && begin.modelEnabled && env.TALOS_PAID_AUTHORIZED==='true'){
          const tier=(choices.length===3||input.message.length>250) && env.TALOS_ADVANCED_MODEL?'advanced':'economy'
          const config=JSON.parse(tier==='advanced'?env.TALOS_ADVANCED_MODEL:env.TALOS_ECONOMY_MODEL)
          const adapter=(deps.providerFactory||selector)(config,env.TALOS_MODEL_KEY,deps.fetchImpl)
          const plan=adapter.prepare(input.message,choices)
          metrics.estimateMicros=plan.maximum
          if((await rpc('reserve',{...keys,amount:plan.maximum})).ok){
            charge=null
            try{
              const result=await plan.call()
              fact=result.fact;charge=result.charge
              Object.assign(metrics,{route:tier,model:adapter.name,usage:result.usage})
            }catch{metrics.route='provider_unconfirmed'}
          }else metrics.route='budget_fallback'
        }
        if(!fact && choices.length>1){reply.content=input.locale==='es'?'¿Qué modelo y característica quieres comparar?':'Which aircraft model and feature would you like to compare?';reply.actions=['Compare sprayers']}
      }
      if(fact){reply.content=fact[input.locale];reply.citations=[fact.url?{url:fact.url,label:'Approved public reference'}:{key:fact.key,label:'Talos '+fact.key+' specifications'}];state.evidence=[fact.id];reply.actions=[]}
      Object.assign(metrics,{durationMs:Date.now()-started,evidence:state.evidence.length,gap:state.escalation==='offered'&&reply.intent==='support',safety:state.safety})
      if(!validReply(reply)) fail(503,'Invalid platform response')
      const finish=await rpc('finish',{...keys,reply,state,metrics,charge,...(input.handoff?{handoff:input.handoff}:{})})
      if(finish.status!=='ok') fail(409,'Conversation changed')
      if(streaming)return res.end(JSON.stringify({type:'result',reply})+'\n')
      return res.status(200).json(reply)
    }catch(e){if(res.headersSent)return res.end(JSON.stringify({type:'error'})+'\n')
      return res.status(e.status||503).json({error:e.status?e.message:'Platform temporarily unavailable'})}
  }
}
export function createAdminHandler({env,rpc,user}){
  return async(req,res)=>{
    try{
      transport(req,res,env)
      const uid=await user(req.headers.authorization)
      if(!uid||!(env.TALOS_ADMIN_IDS||'').split(',').map(id=>id.trim()).includes(uid)) fail(403,'Admin access required')
      if(req.body?.op==='tool'){
        const {id,enabled}=req.body
        if(!['model_selection','playbook_lookup','sales_capture','support_capture'].includes(id)||typeof enabled!=='boolean')fail(400,'Invalid tool control')
        return res.status(200).json(await rpc('tool',{id,enabled,actor:uid}))
      }
      if(req.body?.op==='evaluation'){
        const {total,passed}=req.body
        if(!Number.isSafeInteger(total)||total<=0||total>10000||!Number.isSafeInteger(passed)||passed<0||passed>total) fail(400,'Invalid evaluation totals')
        return res.status(200).json(await rpc('evaluation',{total,passed,actor:uid}))
      }
      if(req.body?.op==='review'){
        const {sid,requestId:rid,status}=req.body
        if(!uuid.test(rid)||typeof sid!=='string'||!/^[a-f0-9]{64}$/.test(sid)||!['queued','in_review','closed'].includes(status))fail(400,'Invalid handoff')
        return res.status(200).json(await rpc('review',{sid,rid,status,actor:uid}))
      }
      if(req.body?.op==='attachment'){
        if(!uuid.test(req.body.requestId)||typeof req.body.sid!=='string'||!/^[0-9a-f]{64}$/.test(req.body.sid)) fail(400,'Invalid request')
        return res.status(200).json(await rpc('attachment',{rid:req.body.requestId,sid:req.body.sid}))
      }
      if(req.body?.op==='config'){
        const {capMicros:cap,modelEnabled:enabled}=req.body
        if(!Number.isSafeInteger(cap)||cap<0||cap>100000000||typeof enabled!=='boolean') fail(400,'Invalid configuration')
        return res.status(200).json(await rpc('config',{cap,enabled,actor:uid}))
      }
      if(req.body?.op!=='overview') fail(400,'Unknown admin operation')
      return res.status(200).json({version:1,...await rpc('admin',{}),tools:toolManifest()})
    }catch(e){return res.status(e.status||503).json({error:e.status?e.message:'Admin service unavailable'})}
  }
}
