// Mount inside the existing Supabase-authenticated workspace or the separate console.
export function mountTalosOperations(root,getToken){
  const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??''})
  const panel=el('details'),summary=el('summary','Talos AI operations'),body=el('section'),status=el('p')
  status.setAttribute('role','status');panel.append(summary,status,body);root.append(panel)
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
      section('Review queue',data.handoffs,t=>[t.created,t.kind,t.email,t.context?.model,t.context?.error,JSON.stringify(t.context?.requirements||{})].filter(Boolean).join(' · '))
      section('Tools',data.tools,t=>t.id+' · '+t.access)
      section('Audit and evaluations',data.events,t=>t.created+' · '+t.kind+' · '+JSON.stringify(t.details))
    }catch(err){if(version===generation)status.textContent=err.message}
  }
  panel.ontoggle=()=>{if(panel.open)load();else{generation++;body.replaceChildren();status.textContent=''}}
  return signedIn=>{generation++;panel.open=false;panel.hidden=!signedIn;body.replaceChildren();status.textContent=''}
}
