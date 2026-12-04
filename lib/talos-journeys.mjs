import {approvedURL} from '../public/talos-contract.mjs'
import {classify} from './chat-core.mjs'
import {runTool} from './talos-tools.mjs'
import {destinations} from '../public/talos-catalog.mjs'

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
  if(/\b(spare|replacement|part number|compatible|accessor\w*|repuesto)\b/i.test(text)) return 'parts'
  if(/\b(navigate|website|financing|contact page|where.*find)\b/i.test(text)) return 'navigation'
  if(/\b(?:my |our )?(?:agras )?t[ -]?\d{2,3}[px]?\s+(?:says|reports|shows|won.t|can.t)|\b(?:abnormality|unable to unlock|keeps disconnecting|link unstable)\b/i.test(text))return 'support'
  const base=classify(text)
  if(base!=='general') return base
  if(/\b(falla|avería|alarma|firmware|malfunction)\b/i.test(text)) return 'support'
  if(/\b(comprar|shopping|package|acres?|acreage)\b/i.test(text)) return 'sales'
  if(/\b(what is|what are|how big|how large|how much does|explain|qué es)\b/i.test(text)) return 'general'
  return state.intent||'general'
}
const normalize=text=>text.trim().toLowerCase().replace(/\s+/g,' ')
const link=(key,label)=>({type:'link',key,label})
export async function journey(input,previous={},ctx={}){
  const text=input.message, state=structuredClone(previous)
  const priorIntent=state.intent
  const intent=input.roi?'roi':input.outcome?'support':input.handoff?input.handoff.kind==='lead'?'sales':'escalation':intentFor(text,state)
  const model=text.match(/\bT[ -]?(\d{2,3}(?:X|P)?)(?!\w)/i)?.[1]?.toUpperCase()
  if(model && state.model!=='T'+model){
    Object.assign(state,{model:'T'+model,firmware:null,error:null,completed:[],reportedChecks:[],safetyHold:false,activeStep:null,asked:[]})
  }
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
  if(!input.handoff&&!state.safetyHold && /\b(upload|attach|send)\b.*\b(screenshot|photo|pdf|file)\b/i.test(text)){
    say('Choose a screenshot or PDF for the technician, then confirm your request.','Elige una captura o PDF y confirma tu solicitud.')
    c.push({type:'upload'})
  }else if(input.handoff){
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
        say('Your assumptions give estimated annual operating savings of '+money(result.savings)+'.','Con tus supuestos, el ahorro anual estimado es '+money(result.savings)+'.')
        c.push({type:'chart',points:[{label:'Drone annual cost',value:result.drone},{label:'Current annual cost',value:result.current}]})
      }else if(input.roi.mode==='payback'){
        const value=result[input.roi.assumptions.scenario==='service'?'service':'boom'].paybackDays
        const estimate=value===null?'No positive payback':value.toFixed(1)+' spray days'
        say('Estimated payback under these assumptions: '+estimate+'.','Amortización estimada con estos supuestos: '+estimate+'.')
      }else{
        say('Illustrative fleet estimate: '+result.recommended.units+' × '+result.recommended.model+'. Confirm field performance and package details with sales.','Estimación ilustrativa: '+result.recommended.units+' × '+result.recommended.model+'. Confirma los detalles con ventas.')
      }
    }else c.push({type:'calculator'})
  }else if(intent==='sales'){
    const values=state.requirements
    const acres=text.match(/\b([\d,]+(?:\.\d+)?)[\s-]*acres?\b/i)
    const crop=text.match(/\b(corn|soybeans?|almonds?|walnuts?|grapes?|rice|wheat|cotton|orchards?)\b/i)
    const passes=text.match(/\b(\d+|one|two|three|four|five|six)\s*(?:passes|applications|times per year)/i)
    const budget=text.match(/\$\s*([\d,.]+\s*k?)/i)
    if(acres) values.acreage=acres[1]
    if(crop) values.crop=crop[1]
    if(passes) values.passes=String(({one:1,two:2,three:3,four:4,five:5,six:6})[passes[1].toLowerCase()]||passes[1])
    if(budget) values.budget=budget[0].trim()
    if(priorIntent==='sales' && state.awaiting && !values[state.awaiting] && !/[?]/.test(text)&&classify(text)==='general'){
      values[state.awaiting]=text.slice(0,120)
    }
    if(model) state.preference='T'+model
    const rows=await tool('product_lookup',{})
    const next=fields.find(([key])=>!values[key])
    state.awaiting=next?.[0]||null
    if(/compare|comparison/i.test(text)){
      c.push({type:'comparison',ids:rows.map(p=>p.id)},{type:'calculator'})
      say('Compare spray tank capacity below. Use your own cost per acre in the calculator.', 'Compara la capacidad de los tanques y usa tu coste por acre.')
     }else if(values.acreage && !values.crop && !values.passes){
      say('How many applications do you typically perform annually, and what crops are you growing?','¿Cuántas aplicaciones realizas al año y qué cultivos tienes?')
    }else if(next && next[0]==='budget' && (passes||crop) && Number.isFinite(Number(String(values.acreage).replaceAll(',',''))*Number(values.passes))){
      const annual=Number(String(values.acreage).replaceAll(',',''))*Number(values.passes)
      say('That gives you approximately '+annual.toLocaleString('en-US')+' sprayed acres per year. These two sprayers are worth comparing. What budget and operating window should we plan around?', 'Son aproximadamente '+annual.toLocaleString('es')+' acres tratados al año. ¿Qué presupuesto y plazo tienes?')
      c.push({type:'product',id:'T100'},{type:'product',id:'T50'},{type:'calculator'},link('drones','Explore Talos products'))
    }else if(next){
      const es={acreage:'¿Cuántos acres vas a tratar?',crop:'¿Qué cultivo tienes?',passes:'¿Cuántas aplicaciones haces al año?',budget:'¿Cuál es tu presupuesto?',operation:'¿Qué requisitos operativos tienes?'}
      say(next[1],es[next[0]])
    }else{
      const preferred=rows.find(p=>p.id===state.preference)
      const orchard=/almond|walnut|orchard/i.test(values.crop)
      const minTank=values.operation.match(/(?:at least|minimum|min)\s*(\d+(?:\.\d+)?)\s*(?:l\b|lit(?:er|re))/i)
      const options=(preferred?[preferred]:orchard?[rows[1]]:rows).filter(p=>!minTank||p.tank>=Number(minTank[1]))
      if(!options.length){
        say('Neither shortlisted configuration meets the requested tank minimum. Sales can check other packages.','Ninguna opción seleccionada alcanza el mínimo solicitado.')
      }
      for(const p of options){c.push({type:'product',id:p.id});if(p.id==='T100')c.push({type:'image',id:'t100'});cite(p.id,p.name)}
      if(options.length)say(orchard&&!preferred?'The T100 is worth a closer look for your orchard. Talos lists an optional mist sprinkler kit. Confirm package cost and refill logistics with sales.':'These models match the sprayer category. A package quote and your field costs will help narrow the choice.','Estas opciones son para pulverización. Solicita una cotización para confirmar costes y requisitos.')
    }
    if(!next||/quote|financ/i.test(text)) c.push({type:'form',kind:'lead'},link('quote','Request a package quote'))
  }else if(intent==='parts'){
    const matches=await tool('compatibility',{model:state.model||''})
    const relevant=/mist|orchard|accessor/i.test(text)
    say(matches.length&&relevant?state.model+' accessory listed by Talos: '+matches.join(', '):'Share the aircraft model and exact part number for a fit check. Talos parts support can confirm a match.','Comparte el modelo y el número de pieza para confirmar la compatibilidad.')
    if(matches.length&&relevant) cite(state.model,'Talos product specifications')
    c.push(link('parts','Browse replacement parts'),link('support','Confirm a part number'))
  }else if(intent==='order'){
    say(ctx.user?'Your identity is verified. Order lookup requires a connected Shopify customer account.':'Order details require a verified customer account. Talos can help with the order through its contact page.','Consulta tu pedido con Talos mediante la página de contacto.')
    c.push(link('quote','Contact Talos about an order'))
  }else if(intent==='escalation'){
    say('I can send your summary to the Talos review queue. Include an email for the technician.','Puedo enviar tu resumen a Talos. Incluye tu correo para el técnico.')
    offer()
  }else if(intent==='navigation'){
    const key=/part/i.test(text)?'parts':/support/i.test(text)?'support':'quote'
    await tool('navigation',{key})
    say(/financ/i.test(text)?'Ask Talos sales about financing options for your package.':'Here is the Talos page for that request.','Aquí está la página de Talos para tu consulta.')
    c.push(link(key,key==='quote'?'Contact Talos':'Open '+key))
  }else if(intent==='support'){
    const reported=/\b(?:already|checked|tested|tried|replaced|restarted|reseated)\b/i.test(text)
    if(reported && !state.reportedChecks.includes(text))state.reportedChecks=[...state.reportedChecks.slice(-11),text.slice(0,320)]
    const fw=text.match(/\b(?:firmware|fw|version)\s*[:v ]*([\d]+(?:\.[\w-]+)+)/i)
    if(fw) state.firmware=fw[1]
    if(!reported && !(state.activeStep&&/^(?:same error|still disconnected)[.! ]*$/i.test(text)) && /error|fault|warning|disconnected|alarma|abnormality|unstable|unable to unlock|(?:says|reports|shows) /i.test(text) && text!==state.error && !/^(troubleshoot an aircraft error|troubleshoot an error)$/i.test(text)){
      state.error=text.slice(0,240);state.completed=[];state.activeStep=null
    }
    if(priorIntent==='support' && state.pending==='error' && !state.error) state.error=text.slice(0,240)
    if(priorIntent==='support' && state.pending==='firmware' && !fw && /^v?\d+(\.\d+)+$/i.test(text)) state.firmware=text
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
        const book=ctx.books?.find(b=>b.model===state.model && (b.firmware==='all'||b.firmware===state.firmware) && normalize(state.error||'').includes(normalize(b.error)))
        if(book){
          const outcome=input.outcome||(state.activeStep&&/\b(?:still (?:fails|happens|persists|disconnected)|didn.t work|same error|still not working)\b/i.test(text)?'persists':null)
          if(state.activeStep && outcome && state.activeStep.book===book.id){
            state.completed.push({...state.activeStep,outcome})
            state.activeStep=null
          }
          const resolved=state.completed.some(d=>d.book===book.id&&d.outcome==='resolved')
          const index=book.steps.findIndex((_,i)=>!state.completed.some(d=>d.book===book.id&&d.index===i))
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
            c.push({type:'checklist',key:state.activeStep.key,items:[book.steps[index]]})
          }else{say('The documented checks are complete. A technician should review the results.','Un técnico debe revisar los resultados.');offer()}
          if(book.url){reply.citations.push({url:book.url,label:book.title});state.evidence.push(book.id)}else cite(book.source,book.title)
          if(book.image)c.push({type:'image',url:book.image.url,alt:book.image.alt})
        }else{
          say('I don’t have an approved procedure for this combination. I can pass the model, warning, and firmware to a technician.','No tengo un procedimiento aprobado para este caso. Puedo enviarlo a un técnico.')
          offer()
        }
      }
    }
  }else{
    say('I can help with sprayer selection, parts, operating costs, or an aircraft warning. What are you working on?','Puedo ayudarte con drones agrícolas, repuestos, costes o un aviso de la aeronave.')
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
export function readBooks(raw='[]'){
  const books=JSON.parse(raw)
  if(!Array.isArray(books)||books.length>100||!books.every(b=>b&&['id','model','firmware','error','title'].every(k=>typeof b[k]==='string'&&b[k].trim())&&(Object.hasOwn(destinations,b.source)||approvedURL(b.url))&&(!b.image||(approvedURL(b.image.url)&&typeof b.image.alt==='string'&&b.image.alt.length>0&&b.image.alt.length<=150))&&Array.isArray(b.steps)&&b.steps.length>0&&b.steps.length<=12&&b.steps.every(s=>typeof s==='string'&&s.length>0&&s.length<=800))) throw Error('Invalid reviewed playbooks')
  return books
}
