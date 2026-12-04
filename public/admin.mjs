import {projectUrl,publishableKey} from './cloud-config.mjs'
const demo=new URLSearchParams(location.search).get('demo')==='1'
const nav=document.querySelector('#nav'),view=document.querySelector('#view'),notice=document.querySelector('#notice'),refresh=document.querySelector('#refresh')
const sections=[['Workspace',[['Overview','panels-top-left'],['Conversations','messages-square'],['Review queue','inbox'],['Knowledge base','book-open']]],['Management',[['Costs','wallet'],['Tools','sliders-horizontal'],['Evaluation','list-checks'],['Audit log','history']]]]
const names=sections.flatMap(([,items])=>items.map(([name])=>name))
let data,client,userId,revision=0,pending=false
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
const pretty=value=>String(value??'—').replaceAll('_',' ')
const money=micros=>(micros/1e6).toLocaleString('en-US',{style:'currency',currency:'USD'})
const date=value=>new Date(value).toLocaleDateString(undefined,{month:'short',day:'numeric',timeZone:'UTC'})
function button(text,fn){const n=node('button',text);n.type='button';n.onclick=fn;return n}
function link(text,href){const a=node('a',text,'link');a.href=href;return a}
function panel(title,parent=view,cls=''){const p=node('section',undefined,'panel '+cls);p.append(node('h2',title));parent.append(p);return p}
function details(row,title){const d=node('details',undefined,'row');d.append(node('summary',title));row.append(d);return d}
function fields(parent,entries){const dl=node('dl');for(const [k,v] of entries){dl.append(node('dt',k),node('dd',v??'—'))}parent.append(dl)}
function empty(parent,msg){parent.append(node('p',msg,'sub'))}
function label(text,input){const l=node('label',text+' ');l.append(input);return l}
function go(name){location.hash=encodeURIComponent(name)}
function section(){try{const name=decodeURIComponent(location.hash.slice(1));return names.includes(name)?name:'Overview'}catch{return 'Overview'}}
function glyph(name){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use')
  svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true');use.setAttribute('href','#i-'+name);svg.append(use);return svg
}
function buildNav(){
  nav.replaceChildren()
  for(const [group,items] of sections){nav.append(node('span',group,'group'));for(const [name,icon] of items){
    const b=button(name,()=>go(name)),i=glyph(icon);b.prepend(i);if(name===section())b.setAttribute('aria-current','page');nav.append(b)
  }}
}
async function call(op,args={}){
  const {data:{session}}=await client.auth.getSession()
  if(!session||session.user.id!==userId)throw Error('Staff sign-in required.')
  const r=await fetch('/api/core-admin',{method:'POST',cache:'no-store',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({op,...args})})
  if(!r.ok)throw Error(r.status===403?'This account needs console access.':'The operations service is unavailable. Try refreshing.')
  return r.json()
}
function locked(message){
  data=null;nav.replaceChildren();view.replaceChildren(node('h1','Staff console'),node('p',message),link('Open staff sign-in','/index.html#cloud'),document.createTextNode(' '),link('Explore demo','?demo=1'));refresh.hidden=true
}
async function load(){
  const current=++revision
  notice.textContent='Loading operations…'
  try{const result=demo?(await import('./admin-demo.mjs')).sampleOverview():await call('overview')
    if(current!==revision)return
    data=result;notice.textContent='';refresh.hidden=false;render()
  }catch(err){if(current===revision){notice.textContent='';locked(err.message);refresh.hidden=!userId}}
}
async function change(op,args,simulate){
  if(pending)return
  pending=true;const current=revision
  try{if(demo){simulate();render();notice.textContent='Demo updated for this visit.'}else{await call(op,args);if(current===revision)await load()}}
  catch(err){if(current===revision){render();notice.textContent=err.message}}
  finally{pending=false}
}
function turnsList(parent,rows){
  if(!rows.length)empty(parent,'No matching turns.')
  for(const t of rows){const d=details(parent,t.question||'Processing turn');fields(d,[['Received',date(t.created)],['Intent',pretty(t.intent)],['Assistant',t.answer],['Route',pretty(t.metrics?.route)],['Tools',t.metrics?.tools?.map(pretty).join(', ')||'None recorded'],['Evidence items',t.metrics?.evidence],['Response time',t.metrics?.durationMs!=null?t.metrics.durationMs+' ms':null],['Confirmed cost',t.charged!=null?money(t.charged):null],['Feedback',({'1':'Helpful','-1':'Unhelpful'})[t.feedback]||'None submitted']])}
}
function overview(){
  const rows=data.turns,open=data.handoffs.filter(h=>h.status!=='closed'),times=rows.map(t=>t.metrics?.durationMs).filter(Number.isFinite)
  const stats=node('div',undefined,'stats')
  for(const [title,val,caption] of [['Recent turns',rows.length,'Latest 100 available'],['Model spend',money(data.confirmedMicros),'Confirmed this month'],['Open handoffs',open.length,'In recent queue'],['Avg. response',times.length?(times.reduce((a,b)=>a+b)/times.length/1000).toFixed(2)+' s':'—','Timed turns in view']]){
    const s=node('div',undefined,'stat');s.append(glyph({'Recent turns':'messages-square','Model spend':'wallet','Open handoffs':'inbox','Avg. response':'activity'}[title]),node('span',title),node('strong',val),node('small',caption));stats.append(s)
  }view.append(stats)
  const split=node('div',undefined,'split');view.append(split)
  const activity=panel('Conversation activity',split),days=Array.from({length:7},(_,i)=>{const d=new Date();d.setUTCDate(d.getUTCDate()-6+i);const key=d.toISOString().slice(0,10);return {day:d,count:rows.filter(t=>t.created?.slice(0,10)===key).length}})
  const chart=node('div',undefined,'chart'),axis=node('div',undefined,'axis'),peak=Math.max(1,...days.map(d=>d.count))
  chart.setAttribute('role','img');chart.setAttribute('aria-label',days.map(d=>date(d.day)+': '+d.count+' turns').join(', '))
  for(const d of days){const bar=node('div',undefined,'bar');bar.style.height=(100*d.count/peak)+'%';bar.title=date(d.day)+' · '+d.count+' turns';bar.append(node('span',d.count));chart.append(bar);axis.append(node('span',d.day.toLocaleDateString(undefined,{weekday:'short',timeZone:'UTC'})))}
  activity.append(chart,axis,node('small','Last 7 days (UTC) · recent turns'))
  const budget=panel('Monthly model budget',split,'budget'),m=node('meter');m.min=0;m.max=Math.max(1,data.capMicros);m.value=data.committedMicros;m.setAttribute('aria-label','Budget committed')
  budget.append(node('strong',money(Math.max(0,data.capMicros-data.committedMicros))),node('small','Available after reservations'),m,node('p',money(data.committedMicros)+' of '+money(data.capMicros)+' committed'),button('View costs',()=>go('Costs')))
  const queue=panel('Needs review');for(const item of open.slice(0,3)){const row=node('div',undefined,'row');row.classList.add('case');const info=node('div');info.append(node('strong',item.context?.error||item.email),node('small',[pretty(item.kind),item.context?.model].filter(Boolean).join(' · ')));row.append(glyph(item.kind==='support'?'inbox':'messages-square'),info,node('span',pretty(item.status),'pill'));queue.append(row)}if(!open.length)empty(queue,'The handoff queue is clear.')
  queue.append(button('Open review queue',()=>go('Review queue')))
}
function conversations(){const p=panel('Recent conversation turns'),search=node('input');search.type='search';search.placeholder='Search question, answer or intent';search.setAttribute('aria-label',search.placeholder)
  const list=node('div');p.append(search,list);const filter=()=>{list.replaceChildren();turnsList(list,data.turns.filter(t=>[t.question,t.answer,t.intent].join(' ').toLowerCase().includes(search.value.toLowerCase())))};search.oninput=filter;filter()
}
function queue(){
  const p=panel('Customer handoffs');if(!data.handoffs.length)empty(p,'No handoffs have been received.')
  for(const h of data.handoffs){const d=details(p,[pretty(h.status),h.context?.model||pretty(h.kind),h.email].join(' · '));fields(d,[['Email',h.email],['Warning',h.context?.error],...Object.entries(h.context?.requirements||{}).map(([k,v])=>[pretty(k),v])])
    const select=node('select');for(const s of ['queued','in_review','closed']){const o=node('option',pretty(s));o.value=s;select.append(o)}select.value=h.status;d.append(label('Review status',select))
    select.onchange=()=>{const status=select.value;change('review',{sid:h.sid,requestId:h.rid,status},()=>{h.status=status})}
    if(h.has_attachment)d.append(button('Download attachment',async()=>{const ver=revision;try{const {attachment}=await call('attachment',{sid:h.sid,requestId:h.rid});if(ver!==revision)return;const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(attachment.data),c=>c.charCodeAt(0))],{type:'application/octet-stream'}));const a=node('a');a.href=url;a.download=h.rid+'.'+({'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'}[attachment.type]||'bin');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch{notice.textContent='Attachment unavailable.'}}))
  }
}
function costs(){
  const p=panel('Budget and routing');fields(p,[['Confirmed expenditure',money(data.confirmedMicros)],['Outstanding reservations',money(data.committedMicros-data.confirmedMicros)],['Alerts',data.alerts.length?data.alerts.join('%, ')+'%':'None']])
  const form=node('form'),cap=node('input'),routing=node('input');Object.assign(cap,{type:'number',min:0,max:100,step:0.01,required:true,value:data.capMicros/1e6});routing.type='checkbox';routing.checked=data.modelEnabled
  form.append(label('Monthly model cap ($)',cap),label('Allow configured model routing',routing),node('button','Save settings'));p.append(form)
  form.onsubmit=e=>{e.preventDefault();const capMicros=Math.round(cap.valueAsNumber*1e6),modelEnabled=routing.checked;change('config',{capMicros,modelEnabled},()=>Object.assign(data,{capMicros,modelEnabled}))}
  const calc=panel('Monthly spending estimate'),volume=node('input'),rate=node('input'),out=node('output')
  for(const [i,n,step] of [[volume,1000,1],[rate,.018,.001]])Object.assign(i,{type:'number',min:0,step,value:n})
  const update=()=>{const cost=volume.valueAsNumber*rate.valueAsNumber;out.textContent=Number.isFinite(cost)&&volume.checkValidity()&&rate.checkValidity()?'Estimated model spend '+money(cost*1e6)+' / month':'Enter valid assumptions.'}
  calc.append(label('Projected model calls',volume),label('Estimated cost per call ($)',rate),out);volume.oninput=rate.oninput=update;update()
}
function tools(){const p=panel('Execution controls');for(const id of ['model_selection','playbook_lookup','sales_capture','support_capture']){const i=node('input');i.type='checkbox';i.checked=data.controls?.[id]!==false;p.append(label(pretty(id),i));i.onchange=()=>{const enabled=i.checked;change('tool',{id,enabled},()=>{data.controls[id]=enabled})}}
  const registry=panel('Tool permissions');fields(registry,data.tools.map(t=>[pretty(t.id),pretty(t.access)]))
}
function render(){
  if(!data)return
  const selected=section();document.querySelector('#breadcrumb').textContent=selected;buildNav();view.replaceChildren(node('h1',selected),node('p',({Overview:'Customer activity, spending and work awaiting review.',Conversations:'Inspect customer questions, answers and execution details.','Review queue':'Review consented sales and technical support requests.','Knowledge base':'Investigate questions that need stronger evidence.',Costs:'Monitor monthly usage and adjust the model budget.',Tools:'Manage assistant capabilities and inspect integration access.',Evaluation:'Recorded retrieval evaluations.', 'Audit log':'Operational events and administrative changes.'})[selected],'sub'))
  if(selected==='Overview')overview()
  else if(selected==='Conversations')conversations()
  else if(selected==='Review queue')queue()
  else if(selected==='Costs')costs()
  else if(selected==='Tools')tools()
  else if(selected==='Knowledge base'){const p=panel('Knowledge gaps');turnsList(p,data.turns.filter(t=>t.metrics?.gap));view.append(link('Open document and retrieval workspace','/index.html#ai-test'))}
  else{const evalOnly=selected==='Evaluation',p=panel(evalOnly?'Evaluation results':'Recent events'),events=data.events.filter(e=>!evalOnly||e.kind==='retrieval_evaluation')
    if(!events.length)empty(p,'No events recorded for this view.')
    for(const e of events){const d=details(p,date(e.created)+' · '+pretty(e.kind));fields(d,Object.entries(e.details||{}).map(([k,v])=>[pretty(k),typeof v==='object'?JSON.stringify(v):v]))}
  }
}
window.addEventListener('hashchange',render);refresh.onclick=load
document.querySelector('#mode').textContent=demo?'Demo · sample data':'Private console'
if(demo)await load()
else{
  try{
    locked('Checking your staff session…')
    const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm')
    client=createClient(projectUrl,publishableKey)
    client.auth.onAuthStateChange((_event,session)=>{
      revision++;userId=session?.user.id;notice.textContent='';locked(userId?'Checking console access…':'Sign in with your Talos staff account.')
      if(userId)setTimeout(load,0)
    })
  }catch{locked('Sign-in service unavailable.')}
}
