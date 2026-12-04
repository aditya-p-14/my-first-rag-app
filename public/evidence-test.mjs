import {embed} from './hybrid.mjs'

export function bindEvidenceTest(client) {
  const panel=document.getElementById('ai-test')
  const form=document.getElementById('ai-query')
  const evidence=document.getElementById('evidence')
  const submit=form.querySelector('button')
  let version=0
  form.onsubmit=async event=>{
    event.preventDefault()
    const question=document.getElementById('ai-question').value.trim()
    if(!question)return
    const current=++version
    submit.disabled=true
    evidence.textContent='Looking up evidence…'
    try{
      const {data,error}=await client.auth.getSession()
      if(error||!data.session)throw Error('Sign in again to search your private manuals.')
      const body={question}
      try{const [vector]=await embed([question]);body.queryEmbedding=vector}catch{}
      if(current!==version)return
      const response=await fetch('/api/retrieve',{
        method:'POST',cache:'no-store',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
        body:JSON.stringify(body)
      })
      if(current!==version)return
      if(!response.ok)throw Error(response.status===401?'Sign in again to search your private manuals.':'Evidence search is unavailable. Try again shortly.')
      const {mode,passages}=await response.json()
      if(current!==version)return
      evidence.textContent=passages.length?passages.length+' passages · '+mode+' search':'No matching evidence.'
      for(const p of passages){
        const article=document.createElement('article')
        for(const [tag,value] of [['h2',p.name],['small',p.loc],['p',p.text]]){
          const node=document.createElement(tag)
          node.textContent=value
          article.append(node)
        }
        evidence.append(article)
      }
    }catch(error){if(current===version)evidence.textContent=error.message}
    finally{if(current===version)submit.disabled=false}
  }
  return signedIn=>{
    panel.hidden=!signedIn
    if(!signedIn){
      version++
      evidence.replaceChildren()
      form.reset()
      submit.disabled=false
    }
  }
}
