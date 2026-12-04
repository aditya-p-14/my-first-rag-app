import {validReply,media} from './talos-contract.mjs'
import {annualSavings} from './talos-calculator.mjs'
import {products,destinations} from './talos-catalog.mjs'
const preview=null // Replaced only in the standalone, offline demo build.
const $=s=>document.querySelector(s)
const thread=$('#thread'), composer=$('#composer'), box=$('#message'), status=$('#status')
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el}
function button(label,fn){const b=node('button',label);b.type='button';b.onclick=fn;return b}
function anchor(key,label,url){const a=node('a',label);a.href=destinations[key]||url;a.target='_blank';a.rel='noopener noreferrer';return a}
function label(text,input){const l=node('label',text+' ');l.append(input);return l}
function markdown(text){
  const frag=document.createDocumentFragment()
  for(const line of text.split('\n')){
    const p=node(line.startsWith('### ')?'h3':'p')
    for(const piece of line.replace(/^### /,'').split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60)/g)){
      if(piece.startsWith('**')&&piece.endsWith('**')) p.append(node('strong',piece.slice(2,-2)))
      else if(piece.startsWith('\x60')&&piece.endsWith('\x60')) p.append(node('code',piece.slice(1,-1)))
      else p.append(piece)
    }
    frag.append(p)
  }
  return frag
}
let pendingFile=null
function uploader(){
  const wrap=node('section',undefined,'upload-card'),input=node('input'),caption=node('output','Choose a controller screenshot or PDF to attach to your next support request.')
  input.type='file';input.accept='image/jpeg,image/png,application/pdf'
  input.onchange=()=>{const f=input.files[0];pendingFile=null
    if(!f){caption.textContent='No attachment selected.';return}
    if(f.size>262144||!input.accept.split(',').includes(f.type)){input.value='';caption.textContent='Choose a PNG, JPEG or PDF under 256 KB.';return}
    pendingFile=f;caption.textContent=f.name+' · '+Math.ceil(f.size/1024)+' KB · ready to attach'
  }
  wrap.append(label('File upload',input),caption,button('Continue to support handoff',()=>send('I need a human technician')));return wrap
}
function formCard(kind){
  const form=node('form',undefined,'request'),email=node('input'), consent=node('input'),file=node('input')
  email.type='email';email.required=true;email.maxLength=254
  consent.type='checkbox';consent.required=true;file.type='file';file.accept='image/jpeg,image/png,application/pdf'
  form.append(node('strong',kind==='lead'?'Request a sales follow-up':'Request technician review'),label('Email',email),label('Optional photo or PDF (256 KB maximum)',file),label('I agree to share this conversation summary and attachment with Talos for follow-up.',consent),node('button','Submit request'))
  if(pendingFile)form.append(node('small','Selected attachment: '+pendingFile.name));
  if(preview){email.value='grower@example.org';form.prepend(node('small','Demo form · stays in this tab'))}
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return
    const handoff={kind,email:email.value,consent:consent.checked}, f=file.files[0]||pendingFile
    if(f){if(f.size>262144||!file.accept.split(',').includes(f.type)){status.textContent='Choose a PNG, JPEG or PDF under 256 KB.';return}
      try{const bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);handoff.attachment={type:f.type,data:btoa(binary)}}catch{status.textContent='The file could not be read.';return}}
    await send('Submit my follow-up request',{handoff})
  }
  return form
}
function quickSavings(requirements={}){
  const form=node('form',undefined,'quick-savings'),inputs={}
  form.append(node('h3','Annual savings estimate'))
  const grid=node('div',undefined,'fields')
  for(const [key,title,value] of [['farmland','Acres',Number(String(requirements.acreage||'').replaceAll(',',''))||800],['passes','Passes / year',Number(requirements.passes)||3],['currentCost','Current $ / acre',6.5],['droneCost','Drone $ / acre',3]]){
    const input=node('input');Object.assign(input,{type:'number',min:0,max:1e9,step:'any',required:true,value});inputs[key]=input;grid.append(label(title,input))
  }
  const result=node('output'),save=node('button','Use estimate in chat');save.type='submit'
  function assumptions(){return {droneFuel:0,currentFuel:0,gasPrice:0,dieselPrice:0,...Object.fromEntries(Object.entries(inputs).map(([k,input])=>[k,input.valueAsNumber]))}}
  function update(){
    const valid=form.checkValidity();save.disabled=!valid;result.textContent=valid?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(annualSavings(assumptions()).savings)+' / year':'Enter valid assumptions.'
  }
  form.append(grid,result,node('small','Illustrative operating savings before equipment purchase.'),save)
  form.oninput=update;form.onsubmit=e=>{e.preventDefault();if(form.reportValidity())send('Use my annual savings estimate',{roi:{mode:'annual_savings',assumptions:assumptions()}})};update();return form
}
const components={
  upload:uploader,
  product(c){
    const p=products.find(x=>x.id===c.id),el=node('section',undefined,'card'),picture=node('img')
    Object.assign(picture,media[c.id.toLowerCase()]);picture.addEventListener('error',()=>{picture.hidden=true},{once:true})
    el.append(picture,node('h3',p.name),node('p',p.tank+' L spray tank'),anchor(p.id,'Check price and availability'));return el
  },
  comparison(c){const t=node('table'),h=t.createTHead().insertRow();for(const s of ['Aircraft','Spray tank'])h.append(node('th',s));const b=t.createTBody();for(const id of c.ids){const p=products.find(x=>x.id===id),r=b.insertRow();r.insertCell().append(anchor(id,p.name));r.insertCell().textContent=p.tank+' L'}return t},
  calculator(c,intent,state){const wrap=node('section',undefined,'calc-wrap'),details=node('details');details.open=intent==='roi';details.append(node('summary','Full operation calculator'));const f=node('iframe');f.title='Agricultural operation calculator';if(preview)f.srcdoc=preview.calculator;else f.src='/roi-calculator.html';f.loading='lazy';details.append(f);if(intent==='roi'){wrap.append(quickSavings(state.requirements),details)}else{
    const reveal=node('details',undefined,'savings-action');reveal.append(node('summary','Calculate potential savings'),quickSavings(state.requirements),details);wrap.append(reveal)
  }return wrap},
  checklist(c){
    const el=node('section',undefined,'check-card'),list=node('ol')
    list.append(...c.items.map(item=>node('li',item)));el.append(node('h3','Diagnostic checklist'),list)
    if(preview&&c.key==='intake-0'){
      let step=0
      const tasks=[c.items[0],'Record the exact warning text for the technician.']
      const output=node('output','0 of 2 recorded'),next=button('Mark complete',()=>{
        list.lastChild.className='completed';step++;output.textContent=step+' of 2 recorded'
        if(step===tasks.length){next.disabled=true;next.textContent='Checklist complete'}else list.append(node('li',tasks[step]))
      })
      el.append(output,next,button('Request technician review',()=>send('I need a human technician')))
    }else for(const [k,title] of [['resolved','Resolved'],['persists','Still happening'],['unable','Unable to check']])el.append(button(title,()=>send(title,{outcome:k,diagnosticKey:c.key})))
    return el
  },
  image(c){
    const image=media[c.id]||{src:c.url,alt:c.alt},fig=node('figure',undefined,'tech-image'),img=node('img');Object.assign(img,image)
    const zoom=button('Enlarge image',()=>{const dialog=node('dialog'),large=node('img');Object.assign(large,image);dialog.append(large,button('Close',()=>dialog.close()));document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal()})
    fig.append(img,node('figcaption',image.alt),zoom);return fig
  },
  chart(c){
    const fig=node('figure',undefined,'chart-card'),bars=node('div');let share=false
    const toggle=button('Show percentage',()=>{share=!share;draw()})
    function draw(){
      bars.replaceChildren();const max=Math.max(1,...c.points.map(p=>Math.abs(p.value))),sum=c.points.reduce((s,p)=>s+Math.abs(p.value),0)
      for(const p of c.points){const bar=node('meter');bar.min=0;bar.max=max;bar.value=Math.abs(p.value)
        const value=share?(sum?100*Math.abs(p.value)/sum:0).toFixed(1)+'% of total':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(p.value)
        bars.append(label(p.label+' · '+value,bar))}
      toggle.textContent=share?'Show dollars':'Show percentage'
    }
    fig.append(node('figcaption','Operating cost comparison'),bars,toggle);draw();return fig
  },
  link:c=>anchor(c.key,c.label),form:c=>formCard(c.kind)
}
function render(r,requestId){
  if(!validReply(r))throw Error('Unexpected response format.')
  for(const el of thread.querySelectorAll('.answer button,.answer input'))el.disabled=true
  const el=node('article',undefined,'message answer');el.append(node('span','Talos','byline'),markdown(r.content))
  let gallery
  for(const c of r.components){
    const component=components[c.type](c,r.intent,r.state);if(c.type==='link')component.classList.add('nav-card')
    if(c.type==='product'){if(!gallery){gallery=node('div',undefined,'products');el.append(gallery)}gallery.append(component)}
    else{gallery=null;el.append(component)}
  }
  if(r.citations.length){const details=node('details',undefined,'sources');details.append(node('summary','Sources'));for(const c of r.citations)details.append(anchor(c.key,c.label,c.url));el.append(details)}
  const actions=node('div',undefined,'actions');for(const a of r.actions)actions.append(button(a,()=>send(a)));el.append(actions)
  if(requestId){
    const feedback=button('Helpful',async()=>{
      try{const response=await fetch('/api/core',{method:'POST',headers:{'Content-Type':'application/json','X-Talos-Session':session},body:JSON.stringify({requestId,feedback:1})})
        if(!response.ok)throw Error();feedback.textContent='Feedback recorded';feedback.disabled=true
      }catch{status.textContent='Feedback could not be recorded.'}})
    actions.append(feedback)
  }
  thread.append(el);el.scrollIntoView({block:'nearest'})
}
let restore=false
let session=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('')
try{if(!preview){if(/^[a-f0-9]{64}$/.test(sessionStorage.talosCore)){session=sessionStorage.talosCore;restore=true}else sessionStorage.talosCore=session}}catch{}
let busy=false,pendingCalculator=null
window.addEventListener('message',e=>{
  if(e.origin!==location.origin||e.data?.type!=='talos.roi.v1'||![...thread.querySelectorAll('iframe')].some(f=>f.contentWindow===e.source))return
  const roi={mode:e.data.mode,assumptions:e.data.assumptions}
  if(busy){pendingCalculator=roi;return}
  send('Use my calculator assumptions',{roi})
})
async function send(message,extra={},retry){
  if(busy||!message.trim())return
  busy=true;$('#send').disabled=true
  const input=retry||{message,locale:$('#language').value,requestId:crypto.randomUUID(),...extra}
  if(!retry){box.value='';thread.append(node('p',message,'message user'));$('#intro')?.remove()}
  status.textContent='Working…'
  try{
    if(preview){const result=await preview.turn(input);render(result);status.textContent='';return}
    const response=await fetch('/api/core',{method:'POST',headers:{'Content-Type':'application/json','X-Talos-Session':session,Accept:'application/x-ndjson'},body:JSON.stringify(input)})
    if(!response.ok)throw Error(response.status===429?'Usage limit reached. Please try again later.':'The assistant could not complete this request.')
    let result
    if(response.headers.get('content-type')?.includes('ndjson')){
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();let pending=''
      while(true){const {done,value}=await reader.read();if(done)break;pending+=value;if(pending.length>100000)throw Error('Invalid response.')
        const lines=pending.split('\n');pending=lines.pop()
        for(const line of lines){const event=JSON.parse(line);if(event.type==='status')status.textContent='Preparing your answer…';if(event.type==='result')result=event.reply;if(event.type==='error')throw Error('Service temporarily unavailable.')}}
    }else result=await response.json()
    render(result,input.requestId);status.textContent=''
  }catch(e){status.textContent=e.message+' ';status.append(button('Retry',()=>send(message,extra,input)))}
  finally{
    busy=false;$('#send').disabled=false;box.focus()
    if(pendingCalculator){const roi=pendingCalculator;pendingCalculator=null;await send('Use my calculator assumptions',{roi})}
  }
}
composer.onsubmit=e=>{e.preventDefault();send(box.value.trim())}
box.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();composer.requestSubmit()}}
for(const el of document.querySelectorAll('[data-prompt]'))el.onclick=()=>send(el.dataset.prompt)

if(restore){
  busy=true;$('#send').disabled=true
  try{
    const response=await fetch('/api/core',{method:'POST',headers:{'Content-Type':'application/json','X-Talos-Session':session},body:'{"op":"resume"}'})
    if(response.ok){
      const rows=await response.json()
      if(Array.isArray(rows)&&rows.length&&rows.every(r=>validReply(r.reply)&&typeof r.question==='string')){
        $('#intro')?.remove()
        for(const row of rows){thread.append(node('p',row.question,'message user'));render(row.reply,row.rid)}
      }
    }
  }catch{status.textContent='Conversation history is temporarily unavailable.'}
  finally{busy=false;$('#send').disabled=false}
}


if(preview){
  preview.mount((sample)=>{thread.append(node('p',sample.prompt,'message user'));render(sample.reply)})
  await send("I'm looking for a drone to spray my 2,000-acre farm.")
  await send('Corn, four applications per year.')
  thread.scrollTop=0
}
