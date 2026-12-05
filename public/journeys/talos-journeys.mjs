import {approvedURL} from '../talos-contract.mjs'
import {classify} from './chat-core.mjs'
import {matchingPlaybooks,validAliases} from './reviewed-lookup.mjs'
import {runTool} from './talos-tools.mjs'
import {collectSalesNumbers,shortlist} from './talos-shortlist.mjs'
import {destinations} from '../talos-catalog.mjs'

const fields = [
  ['acreage','How many acres will you treat?'],
  ['crop','What crop are you treating?'],
  ['passes','How many applications do you expect each year?'],
  ['budget','What budget range should we use for the package?'],
  ['operation','What matters most in the field, such as refill access or acres per day?']
]
const unsafe = /\b(smok\w*|fire|swollen|injur\w*|flyaway|bypass|override|disable.*(?:safety|interlock)|battery.*hot|disable.*(?:remote id|obstacle avoidance)|humo|incendio)\b/i
function intentFor(text,state){
  if(unsafe.test(text)) return 'support'
  if(/\b(human|technician|escalate|técnico)\b/i.test(text)) return 'escalation'
  if(/\b(my order|order status|track.*order|pedido)\b/i.test(text)) return 'order'
  if(/\b(?:error|fault|warning|disconnected)\b/i.test(text))return 'support'
  if(/\b(navigate|website|financing|contact page|where.*find)\b/i.test(text)) return 'navigation'
  if(/\b(?:my |our )?(?:agras )?t[ -]?\d{2,3}[px]?\s+(?:says|reports|shows|won.t|can.t)|\b(?:abnormality|unable to unlock|keeps disconnecting|link unstable)\b/i.test(text))return 'support'
  if(/\b(?:spare|replacement|parts?|part number|accessor\w*|repuesto|sku|tank filter|mist(?: sprinkler)? kit)\b|\bypc\./i.test(text)) return 'navigation'
  const base=classify(text)
  if(base!=='general') return base
  if(/\b(falla|avería|alarma|firmware|malfunction)\b/i.test(text)) return 'support'
  if(/\b(comprar|shopping|package|acres?|acreage)\b/i.test(text)) return 'sales'
  if(/\b(what is|what are|how big|how large|how much does|explain|qué es)\b/i.test(text)) return 'general'
  return state.intent||'general'
}
const link=(key,label)=>({type:'link',key,label})
export async function journey(input,previous={},ctx={}){
  const text=input.message, state=structuredClone(previous)
  const priorIntent=state.intent==='parts'?'general':state.intent
  if (state.intent==='parts') state.intent='general'
  const model=text.match(/\bT[ -]?(\d{2,3}(?:X|P)?)(?!\w)/i)?.[1]?.toUpperCase()
  if(model && state.model!=='T'+model){
    Object.assign(state,{model:'T'+model,firmware:null,error:null,completed:[],reportedChecks:[],safetyHold:false,activeStep:null,asked:[]})
  }
  const books=ctx.books||[]
  const reportedFirmware=text.match(/\b(?:firmware|fw|version)\s*[:v ]*([\d]+(?:\.[\w-]+)+)/i)?.[1]
  const symptoms=matchingPlaybooks(books,text,state.model,reportedFirmware||state.firmware,{allowUnknownFirmware:true})
  const intent=input.roi?'roi':input.outcome?'support':input.handoff?input.handoff.kind==='lead'?'sales':'escalation':
    symptoms.length&&intentFor(text,{})==='general'?'support':intentFor(text,state)
  state.intent=intent
  state.safety=unsafe.test(text)
  if(state.safety)state.safetyHold=true
  state.requirements ||= {}
  state.completed ||= []
  state.asked ||= []
  state.reportedChecks ||= []
  state.tools=[]
  state.evidence=[]
  const reply={version:1,intent,content:'',components:[],citations:[],actions:[],state:{}}
  const c=reply.components
  const tool=async(id,args,context)=>{const result=await runTool(id,args,context); state.tools.push(id);return result}
  const say=(en,es)=>{reply.content=input.locale==='es'?es:en}
  const cite=(key,label)=>{reply.citations.push({key,label});state.evidence.push(key)}
  const offer=()=>{state.escalation='offered';c.push({type:'form',kind:'support'},link('support','Technical support'))}
  if(input.handoff){
    if(!previous.offered?.includes(input.handoff.kind)) throw Object.assign(Error('Form unavailable'),{status:409})
    await tool('human_escalation',input.handoff,{consent:input.handoff.consent,offered:previous.offered})
    state.escalation=input.handoff.kind==='support'?'queued':state.escalation
    say('Your request is in the Talos review queue.','Tu solicitud está en la cola de revisión de Talos.')
  }else if(intent==='roi'){
    say('Enter your assumptions to compare annual savings, payback, or fleet capacity. You can change the figures here.','Introduce tus supuestos para comparar ahorro, amortización o capacidad.')
    if(input.roi){
      const result=await tool(input.roi.mode,input.roi.assumptions)
      state.roi=input.roi
      const money=n=>n.toLocaleString(input.locale,{style:'currency',currency:'USD',maximumFractionDigits:0})
      if(input.roi.mode==='annual_savings'){
        const amount=money(Math.abs(result.savings))
        if(result.savings<0)say('Your assumptions give an estimated annual operating cost increase of '+amount+'.','Con tus supuestos, el aumento anual estimado del costo es '+amount+'.')
        else say('Your assumptions give estimated annual operating savings of '+amount+'.','Con tus supuestos, el ahorro anual estimado es '+amount+'.')
        c.push({type:'chart',points:[{label:'Drone annual cost',value:result.drone},{label:'Current annual cost',value:result.current}]})
      }else if(input.roi.mode==='payback'){
        const value=result[input.roi.assumptions.scenario==='service'?'service':'boom'].paybackDays
        if(value===null)say('There is no positive payback under these assumptions.','Con estos supuestos, la inversión no se recupera.')
        else{
          const days=Math.round(value)
          say('Estimated payback under these assumptions: '+days+' spray days.','Amortización estimada con estos supuestos: '+days+' días de aplicación.')
        }
      }else{
        const estimates=result.candidates.map(c=>c.units+' × '+c.model)
        say('Illustrative fleet estimate: '+estimates.join(' or ')+'. Confirm field performance and package details with sales.','Estimación ilustrativa: '+estimates.join(' o ')+'. Confirma los detalles con ventas.')
      }
    }else c.push({type:'calculator'})
  }else if(ctx.catalog && intent==='general' && model && /tank|capacity|capacidad|tanque/i.test(text)){
    const rows=await tool('product_lookup',{},{catalog:ctx.catalog})
    const aircraft=rows.find(p=>p.model==='T'+model)
    if(aircraft){
      c.push({type:'aircraft',aircraft})
      reply.citations.push({url:aircraft.url,label:aircraft.name.slice(0,150)})
      state.evidence.push(aircraft.id)
      say('Here is the aircraft from the approved catalog.','Esta es la aeronave del catálogo aprobado.')
    }else{
      say('I do not have an approved catalog entry for that aircraft.','No hay una ficha aprobada para esa aeronave.')
    }
  }else if(intent==='sales'){
    const values=state.requirements
    collectSalesNumbers(text,values)
    const crop=text.match(/\b(corn|soybeans?|almonds?|walnuts?|grapes?|rice|wheat|cotton|orchards?)\b/i)
    if(crop) values.crop=crop[1]
    if(priorIntent==='sales' && state.awaiting && !values[state.awaiting] && !/[?]/.test(text)&&classify(text)==='general'){
      values[state.awaiting]=text.slice(0,120)
    }
    if(model) state.preference='T'+model
    const catalogRows=await tool('product_lookup',{},{catalog:ctx.catalog})
    const rows=catalogRows.filter(p=>typeof p.tank==='number'&&Number.isFinite(p.tank)&&p.tank>0)
    const comparison=items=>ctx.catalog
      ? {type:'aircraft_comparison',aircraft:items.slice(0,6)}
      : {type:'comparison',ids:items.map(p=>p.id)}
    if (!rows.length) {
      say('No approved aircraft with a verified spray tank are available for this comparison. Talos sales can help you compare drones.',
        'No hay aeronaves aprobadas con tanque de pulverización verificado para esta comparación. Ventas de Talos puede ayudarte.')
      c.push(link('quote','Contact Talos sales'))
    } else {
      const next=fields.find(([key])=>!values[key])
      state.awaiting=next?.[0]||null
      if(next && /compare|comparison/i.test(text)){
        c.push(comparison(rows),{type:'calculator'})
        say('Compare spray tank capacity below. Use your own cost per acre in the calculator.', 'Compara la capacidad de los tanques y usa tu coste por acre.')
      }else if(next){
        const es={acreage:'¿Cuántos acres vas a tratar?',crop:'¿Qué cultivo tienes?',passes:'¿Cuántas aplicaciones haces al año?',budget:'¿Cuál es tu presupuesto?',operation:'¿Qué requisitos operativos tienes?'}
        say(next[1],es[next[0]])
      }else{
        const result=shortlist(rows,values,state.preference,input.locale)
        reply.content=result.content
        if(/compare|comparison/i.test(text)&&result.options.length)c.push(comparison(result.options),{type:'calculator'})
        for(const p of result.options.slice(0,6)){
          c.push(ctx.catalog?{type:'aircraft',aircraft:p}:{type:'product',id:p.id})
          if(p.id==='T100')c.push({type:'image',id:'t100'})
          if(ctx.catalog){reply.citations.push({url:p.url,label:p.name.slice(0,150)});state.evidence.push(p.id)}
          else cite(p.id,p.name)
        }
        if(result.usedRates)cite('roi','Talos ROI calculator')

      }
      if(!next||/quote|financ/i.test(text)) c.push({type:'form',kind:'lead'},link('quote','Request a package quote'))
    }
  }else if(intent==='order'){
    say(ctx.user?'Your identity is verified. Order lookup requires a connected Shopify customer account.':'Order details require a verified customer account. Talos can help with the order through its contact page.','Consulta tu pedido con Talos mediante la página de contacto.')
    c.push(link('quote','Contact Talos about an order'))
  }else if(intent==='escalation'){
    say('I can send your summary to the Talos review queue. Include an email for the technician.','Puedo enviar tu resumen a Talos. Incluye tu correo para el técnico.')
    offer()
  }else if(intent==='navigation'){
    const key=/support/i.test(text)?'support':'quote'
    await tool('navigation',{key})
    say(/financ/i.test(text)?'Ask Talos sales about financing options for your package.':'Here is the Talos page for that request.','Aquí está la página de Talos para tu consulta.')
    c.push(link(key,key==='quote'?'Contact Talos':'Open '+key))
  }else if(intent==='support'){
    const reported=/\b(?:already|checked|tested|tried|replaced|restarted|reseated)\b/i.test(text)
    if(reported && !state.reportedChecks.includes(text))state.reportedChecks=[...state.reportedChecks.slice(-11),text.slice(0,320)]
    if(reportedFirmware) state.firmware=reportedFirmware
    const repeatedSymptom=state.activeStep && symptoms.length===1 && symptoms[0].id===state.activeStep.book
    const stillPresent=repeatedSymptom && /\b(?:still|again|persists)\b/i.test(text)
    if(!reported && !repeatedSymptom && !(state.activeStep&&/^(?:same error|still disconnected)[.! ]*$/i.test(text)) && (symptoms.length||/error|fault|warning|disconnected|alarma|abnormality|unstable|unable to unlock|(?:says|reports|shows) /i.test(text)) && text!==state.error && !/^(troubleshoot an aircraft error|troubleshoot an error)$/i.test(text)){
      state.error=text.slice(0,240);state.completed=[];state.activeStep=null
    }
    if(priorIntent==='support' && state.pending==='error' && !state.error) state.error=text.slice(0,240)
    if(priorIntent==='support' && state.pending==='firmware' && !reportedFirmware && /^v?\d+(\.\d+)+$/i.test(text)) state.firmware=text
    if(state.safetyHold){
      say('Pause operation and contact a Talos technician for this safety issue.','Suspende la operación y contacta con un técnico de Talos.')
      offer()
    }else{
      const missing=['model','error','firmware'].find(k=>!state[k]&&!state.asked.includes(k))
      if(missing){
        state.pending=missing;state.asked.push(missing)
        const prompts={model:['Which aircraft model is showing the issue?','¿Qué modelo de aeronave tienes?'],error:['What exact warning appears on the controller?','¿Qué aviso exacto aparece en el control?'],firmware:['Which firmware version is installed? You can say “unknown.”','¿Qué versión de firmware utilizas? Puedes responder «desconocida».']}
        say(...prompts[missing])
      }else{
        const matches=matchingPlaybooks(books,state.error,state.model,state.firmware)
        const book=matches.length===1?matches[0]:null
        if(book){
          const outcome=input.outcome||(stillPresent?'persists':null)||(state.activeStep&&/\b(?:still (?:fails|happens|persists|disconnected)|didn.t work|same error|still not working)\b/i.test(text)?'persists':null)
          if(state.activeStep && outcome && state.activeStep.book===book.id){
            state.completed.push({...state.activeStep,outcome})
            state.activeStep=null
          }
          const resolved=state.completed.some(d=>d.book===book.id&&d.outcome==='resolved')
          const index=book.steps.findIndex((_,i)=>!state.completed.some(d=>d.book===book.id&&d.index===i))
          let citationLabel=book.title
          if(state.completed.some(d=>d.book===book.id&&d.outcome==='unable')){
            say('A documented check could not be completed. A technician should review the case.','Un técnico debe revisar la comprobación pendiente.');offer()
          }else if(resolved){say('Recorded as resolved.','Registrado como resuelto.')}
          else if(state.activeStep && reported && !outcome){
            if(state.activeStep.askedOutcome){
              say('I recorded the attempted check. A technician can review the outcome with you.','He registrado la comprobación. Un técnico puede revisarla contigo.');offer()
            }else{
              state.activeStep.askedOutcome=true
              say('I recorded that you already tried it. Did the warning clear or is it still happening?','He registrado que ya lo intentaste. ¿Se solucionó o persiste el aviso?')
              c.push({type:'checklist',key:state.activeStep.key,items:[input.locale==='es'?'Registra el resultado.':'Record the outcome of the completed check.']})
            }
          }else if(index>=0){
            if(state.activeStep?.book!==book.id||state.activeStep.index!==index)state.activeStep={book:book.id,index,key:book.id+'-'+index+'-'+input.requestId}
            say('Follow this approved check, then record what happened.','Sigue esta comprobación aprobada y registra el resultado.')
            const step=book.steps[index]
            if(typeof step==='object') citationLabel=stepCitation(book.title,step)
            c.push({type:'checklist',key:state.activeStep.key,items:[typeof step==='string'?step:step.text]})
          }else{say('The documented checks are complete. A technician should review the results.','Un técnico debe revisar los resultados.');offer()}
          if(book.url){reply.citations.push({url:book.url,label:citationLabel});state.evidence.push(book.id)}else cite(book.source,citationLabel)
          if(book.image)c.push({type:'image',url:book.image.url,alt:book.image.alt})
        }else if(matches.length>1){
          say('More than one reviewed procedure matches this warning. A technician can confirm which applies.','Hay varios procedimientos revisados para este aviso. Un técnico puede confirmar cuál corresponde.')
          offer()
        }else{
          say('I don’t have an approved procedure for this combination. I can pass the model, warning, and firmware to a technician.','No tengo un procedimiento aprobado para este caso. Puedo enviarlo a un técnico.')
          offer()
        }
      }
    }
  }else{
    say('I can help with sprayer selection, operating costs, or an aircraft warning. What are you working on?','Puedo ayudarte con drones agrícolas, costes o un aviso de la aeronave.')
    reply.actions=['Compare sprayers','Estimate ROI','Troubleshoot an error']
  }
  const permittedForms={lead:'sales_capture',support:'support_capture'}
  if(c.some(x=>x.type==='form'&&x.kind==='support')&&ctx.controls?.support_capture===false){
    say('Use Talos technical support to request a technician review.','Solicita una revisión con el soporte técnico de Talos.')
  }
  reply.components=c.filter(x=>x.type!=='form'||ctx.controls?.[permittedForms[x.kind]]!==false)
  state.offered=reply.components.filter(x=>x.type==='form').map(x=>x.kind)
  reply.state={model:state.model||null,escalation:state.escalation||null,requirements:state.requirements,completed:state.completed.length}
  return {state,reply}
}
function stepCitation(title,{firstPage,lastPage=firstPage}){
  const pages=firstPage===lastPage?'p. '+firstPage:'pp. '+firstPage+'–'+lastPage
  return title+', '+pages
}
function validReviewedStep(step,title){
  const text=typeof step==='string'?step:step?.text
  if(typeof text!=='string'||!text.trim()||text.length>800)return false
  if(typeof step==='string')return true
  const {firstPage,lastPage=firstPage}=step
  return Number.isSafeInteger(firstPage)&&firstPage>0&&Number.isSafeInteger(lastPage)&&
    lastPage>=firstPage&&stepCitation(title,step).length<=150
}
export function readBooks(raw='[]'){
  const books=JSON.parse(raw)
  if(!Array.isArray(books)||books.length>100||!books.every(b=>b&&['id','model','firmware','error','title'].every(k=>typeof b[k]==='string'&&b[k].trim())&&(Object.hasOwn(destinations,b.source)||approvedURL(b.url))&&validAliases(b.aliases)&&(!b.image||(approvedURL(b.image.url)&&typeof b.image.alt==='string'&&b.image.alt.length>0&&b.image.alt.length<=150))&&Array.isArray(b.steps)&&b.steps.length>0&&b.steps.length<=12&&b.steps.every(step=>validReviewedStep(step,b.title)))) throw Error('Invalid reviewed playbooks')
  return books
}
