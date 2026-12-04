// Mount inside the existing Supabase-authenticated workspace or the separate console.
export function mountTalosOperations(root,getToken){
  const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''})
  const panel=el('details'),summary=el('summary','Talos AI operations'),body=el('section'),status=el('p')
  status.setAttribute('role','status');panel.append(summary,status,body)
  const consoleLink=el('a','Open Talos AI Console ↗')
  consoleLink.href='/admin.html'
  root.append(consoleLink,panel)
  let generation=0
  async function call(op,fields={}){
    const token=await getToken()
    if(!token)throw Error('Sign in required.')
    const res=await fetch('/api/core-admin',{method:'POST',cache:'no-store',credentials:'omit',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op,...fields})})
    if(!res.ok)throw Error(res.status===403?'Admin access required.':'Operations service unavailable.')
    return res.json()
  }
  const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4}).format(n/1000000)
  async function load(){
    const version=++generation;body.replaceChildren();status.textContent='Loading…'
    try{
      const data=await call('overview')
      if(version!==generation)return
      status.textContent='Monthly model usage '+money(data.confirmedMicros)+' confirmed, '+money(data.committedMicros)+' including reservations.'
      if(data.alerts.length)body.append(el('p','Budget thresholds reached: '+data.alerts.join('%, ')+'%.'))
      const form=el('form'),cap=el('input'),enabled=el('input'),budgetLabel=el('label','Monthly model cap (USD) '),enabledLabel=el('label','Allow configured model routing ')
      Object.assign(cap,{type:'number',min:0,max:100,step:0.01,value:data.capMicros/1000000,required:true})
      enabled.type='checkbox';enabled.checked=data.modelEnabled;budgetLabel.append(cap);enabledLabel.append(enabled)
      form.append(budgetLabel,enabledLabel,el('button','Save settings'));body.append(form)
      form.onsubmit=async e=>{e.preventDefault();try{await call('config',{capMicros:Math.round(cap.valueAsNumber*1e6),modelEnabled:enabled.checked});await load()}catch(err){status.textContent=err.message}}
      const section=(title,rows,describe)=>{
        const details=el('details');details.append(el('summary',title+' ('+rows.length+')'));const list=el('ul')
        for(const row of rows)list.append(el('li',describe(row)))
        details.append(list);body.append(details)
      }
      section('Conversations',data.turns,t=>[t.created,t.intent,t.question,t.answer,t.metrics?.durationMs+' ms'].filter(Boolean).join(' · '))
      section('Knowledge gaps',data.turns.filter(t=>t.metrics?.gap),t=>t.question)
      const queue=el('details');queue.append(el('summary','Review queue ('+data.handoffs.length+')'));body.append(queue)
      for(const item of data.handoffs){
        const row=el('article'),select=el('select'),label=el('label','Review status ')
        row.append(el('p',[item.created,item.kind,item.email,item.context?.model,item.context?.error,JSON.stringify(item.context?.requirements||{})].filter(Boolean).join(' · ')))
        for(const value of ['queued','in_review','closed']){const option=el('option',value.replace('_',' '));option.value=value;select.append(option)}
        select.value=item.status;label.append(select);row.append(label);queue.append(row)
        select.onchange=async()=>{select.disabled=true;try{await call('review',{sid:item.sid,requestId:item.rid,status:select.value});await load()}catch(err){status.textContent=err.message;select.value=item.status;select.disabled=false}}
        if(item.has_attachment){
          const download=el('button','Download customer attachment');row.append(download)
          download.onclick=async()=>{try{
            const {attachment}=await call('attachment',{sid:item.sid,requestId:item.rid})
            if(version!==generation)return
            const bytes=Uint8Array.from(atob(attachment.data),c=>c.charCodeAt(0))
            const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}))
            const a=el('a');a.href=url;a.download='handoff-'+item.rid+'.'+({'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'}[attachment.type]||'bin')
            a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
          }catch(err){status.textContent='Attachment unavailable.'}}
        }
      }
      section('Tools',data.tools,t=>t.id+' · '+t.access)
      const controls=el('details');controls.append(el('summary','Tool controls'));body.append(controls)
      for(const id of ['model_selection','playbook_lookup','sales_capture','support_capture']){
        const label=el('label',id.replaceAll('_',' ')+' '),toggle=el('input')
        toggle.type='checkbox';toggle.checked=data.controls?.[id]!==false;label.append(toggle);controls.append(label)
        toggle.onchange=async()=>{toggle.disabled=true;try{await call('tool',{id,enabled:toggle.checked});await load()}catch(err){status.textContent=err.message;toggle.checked=!toggle.checked;toggle.disabled=false}}
      }
      section('Audit and evaluations',data.events,t=>t.created+' · '+t.kind+' · '+JSON.stringify(t.details))
    }catch(err){if(version===generation)status.textContent=err.message}
  }
  panel.ontoggle=()=>{if(panel.open)load();else{generation++;body.replaceChildren();status.textContent=''}}
  return signedIn=>{consoleLink.hidden=!signedIn;generation++;panel.open=false;panel.hidden=!signedIn;body.replaceChildren();status.textContent=''}
}
