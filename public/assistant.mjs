import {aircraftPresentation} from './aircraft-presentation.mjs'
import {chatErrorMessage} from './talos-chat-error.mjs'
import {validReply,media} from './talos-contract.mjs'
import {products,destinations} from './talos-catalog.mjs'
const $=s=>document.querySelector(s)
const thread=$('#thread'), composer=$('#composer'), box=$('#message'), status=$('#status')
const themeButton = $('#theme')
const preferredTheme = matchMedia('(prefers-color-scheme: dark)')
const themeKey = 'talos.chat.appearance'
let appearance
try { appearance = localStorage.getItem(themeKey) } catch {}
function applyAppearance() {
  const dark = appearance === 'dark' || (appearance !== 'light' && preferredTheme.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  themeButton.setAttribute('aria-pressed', String(dark))
  themeButton.querySelector('.theme-label').textContent = dark ? 'Light mode' : 'Dark mode'
  themeButton.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode')
}
themeButton.onclick = () => {
  appearance = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
  try { localStorage.setItem(themeKey, appearance) } catch {}
  applyAppearance()
}
preferredTheme.addEventListener('change', applyAppearance)
applyAppearance()
const demo=new URLSearchParams(location.search).get('demo')==='1'
const demoChat=demo?(await import('./talos-demo.mjs')).createDemoChat():null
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
function formCard(kind){
  const form=node('form',undefined,'request'),email=node('input'), consent=node('input'),crmConsent=node('input'),file=node('input')
  email.type='email';email.required=true;email.maxLength=254
  crmConsent.type='checkbox';consent.type='checkbox';consent.required=true;file.type='file';file.accept='image/jpeg,image/png,application/pdf'
  form.append(node('strong',kind==='lead'?'Request a sales follow-up':'Request technician review'),label('Email',email),label('Optional photo or PDF (256 KB maximum)',file),label('I agree to share this conversation summary and attachment with Talos for follow-up.',consent),label('Allow Talos to send my email and summary to Zoho for follow-up (optional).',crmConsent),node('button','Submit request'))
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return
    const handoff={kind,email:email.value,consent:consent.checked,crmConsent:crmConsent.checked}, f=file.files[0]
    if(f){if(f.size>262144||!file.accept.split(',').includes(f.type)){status.textContent='Choose a PNG, JPEG or PDF under 256 KB.';return}
      try{const bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);handoff.attachment={type:f.type,data:btoa(binary)}}catch{status.textContent='The file could not be read.';return}}
    await send('Submit my follow-up request',{handoff})
  }
  return form
}
function aircraftCard(p){
  const el=node('section',undefined,'card'), details=aircraftPresentation[p.url]
  if(details){
    const img=node('img');img.src=details.image;img.alt=p.name;img.loading='lazy';img.width=700;img.height=420
    img.onerror=()=>img.remove();el.append(img)
  }
  el.append(node('p','Drone overview','product-kind'),node('h3',p.name))
  if(details)el.append(node('p',details.summary))
  const specs=node('div',undefined,'product-specs')
  specs.append(node('span',p.tank===null?'Spray capacity not verified':p.tank+' L spray tank'))
  if(details)for(const fact of details.details)specs.append(node('span',fact))
  el.append(specs)
  if(details){el.append(node('p',details.note));const source=node('details');source.append(node('summary','About these details'),node('p','Photo and descriptive details: Talos product page, checked December 4, 2026. Tank capacity comes from the reviewed catalog. These are product details, not a quote or operating procedure.'));el.append(source)}
  el.append(anchor(null,'View full specifications ↗',p.url));return el
}
const components={
  aircraft:c=>aircraftCard(c.aircraft),
  aircraft_comparison(c){const t=node('table'),h=t.createTHead().insertRow();for(const s of ['Aircraft','Spray tank'])h.append(node('th',s));const b=t.createTBody();for(const p of c.aircraft){const r=b.insertRow();r.insertCell().append(anchor(null,p.name,p.url));r.insertCell().textContent=p.tank===null?'Unavailable':p.tank+' L'}return t},
  product(c){const p=products.find(x=>x.id===c.id);return aircraftCard({...p,url:destinations[p.id]})},
  comparison(c){const t=node('table'),h=t.createTHead().insertRow();for(const s of ['Aircraft','Spray tank'])h.append(node('th',s));const b=t.createTBody();for(const id of c.ids){const p=products.find(x=>x.id===id),r=b.insertRow();r.insertCell().append(anchor(id,p.name));r.insertCell().textContent=p.tank+' L'}return t},
  calculator(){const wrap=node('div',undefined,'calc-wrap'),f=node('iframe');f.title='Agricultural operation calculator';f.src='/roi-calculator.html';f.loading='lazy';wrap.append(f);return wrap},
  checklist(c){const el=node('section',undefined,'check-card'),list=node('ol');for(const item of c.items)list.append(node('li',item));el.append(list);for(const [k,title] of [['resolved','Resolved'],['persists','Still happening'],['unable','Unable to check']])el.append(button(title,()=>send(title,{outcome:k,diagnosticKey:c.key})));return el},
  image(c){const img=node('img');Object.assign(img,media[c.id]||{src:c.url,alt:c.alt});img.loading='lazy';return img},
  chart(c){const fig=node('figure',undefined,'chart-card');const max=Math.max(1,...c.points.map(p=>Math.abs(p.value)));for(const p of c.points){const bar=node('meter');bar.min=0;bar.max=max;bar.value=Math.abs(p.value);fig.append(label(p.label+' '+p.value.toLocaleString(),bar))}return fig},
  link:c=>anchor(c.key,c.label),form:c=>formCard(c.kind)
}
function render(r,requestId){
  if(!validReply(r))throw Error('Unexpected response format.')
  for(const el of thread.querySelectorAll('.answer button,.answer input'))el.disabled=true
  const el=node('article',undefined,'message answer');el.append(node('span','Talos','byline'),markdown(r.content))
  for(const c of r.components){const part=components[c.type](c);if(part.tagName==='TABLE'){const wrap=node('div',undefined,'table-wrap');wrap.append(part);el.append(wrap);if(c.type==='aircraft_comparison'||c.type==='comparison'){const cards=node('div',undefined,'products');for(const p of (c.aircraft||c.ids.map(id=>({...products.find(p=>p.id===id),url:destinations[id]}))))cards.append(aircraftCard(p));el.append(cards)}}else el.append(part)}
  if(r.citations.length){const details=node('details',undefined,'sources');details.append(node('summary','Sources'));for(const c of r.citations)details.append(demo&&c.label.startsWith('Synthetic example')?node('p',c.label):anchor(c.key,c.label,c.url));el.append(details)}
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
if(!demo)try{if(/^[a-f0-9]{64}$/.test(sessionStorage.talosCore)){session=sessionStorage.talosCore;restore=true}else sessionStorage.talosCore=session}catch{}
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
    if(demo){
      render(await demoChat(input))
      status.textContent=''
      return
    }
    const response=await fetch('/api/core',{method:'POST',headers:{'Content-Type':'application/json','X-Talos-Session':session,Accept:'application/x-ndjson'},body:JSON.stringify(input)})
    if(!response.ok)throw Error(await chatErrorMessage(response,input.locale))
    let result
    if(response.headers.get('content-type')?.includes('ndjson')){
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();let pending=''
      while(true){const {done,value}=await reader.read();if(done)break;pending+=value;if(pending.length>100000)throw Error('Invalid response.')
        const lines=pending.split('\n');pending=lines.pop()
        for(const line of lines){const event=JSON.parse(line);if(event.type==='status')status.textContent='Preparing your answer…';if(event.type==='result')result=event.reply;if(event.type==='error')throw Error('Service temporarily unavailable.')}}
    }else result=await response.json()
    render(result,input.requestId);status.textContent=''
  }catch(e){status.textContent=e.message+' ';status.append(button('Retry',()=>send(message,extra,input)))
    if(!demo){const link=node('a','Open interactive demo');link.href='/assistant.html?demo=1';status.append(' ',link)}
  }
  finally{
    busy=false;$('#send').disabled=false;box.focus()
    if(pendingCalculator){const roi=pendingCalculator;pendingCalculator=null;await send('Use my calculator assumptions',{roi})}
  }
}
composer.onsubmit=e=>{e.preventDefault();send(box.value.trim())}
box.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();composer.requestSubmit()}}
if(demo){
  const notice=$('#demo-notice')
  notice.hidden=false
  notice.textContent='Interactive demo · Conversation resets on reload. Use sample details. No staff requests or feedback are submitted.'
  $('#intro h1').textContent='Ask Talos demo'
  const support=$('[data-prompt="Troubleshoot an aircraft error"]')
  support.textContent='Try a sample support case'
  support.dataset.prompt='My T55 reports a sample display warning, firmware 1.2'
}
for(const el of document.querySelectorAll('[data-prompt]'))el.onclick=()=>send(el.dataset.prompt)

if(restore){
  busy=true;$('#send').disabled=true
  try{
    const response=await fetch('/api/core',{method:'POST',headers:{'Content-Type':'application/json','X-Talos-Session':session},body:'{"op":"resume"}'})
    if(response.ok){
      const rows=await response.json()
      if(Array.isArray(rows)){
        $('#intro')?.remove()
        for(const row of rows.filter(r=>r?.reply?.intent!=='parts'&&validReply(r?.reply)&&typeof r.question==='string')){thread.append(node('p',row.question,'message user'));render(row.reply,row.rid)}
      }
    }
  }catch{status.textContent='Conversation history is temporarily unavailable.'}
  finally{busy=false;$('#send').disabled=false}
}

