import {mountTalosOperations} from './talos-admin.mjs'
import {bindEvidenceTest} from './evidence-test.mjs'
import {embed,windowsFor,rerank} from './hybrid.mjs'
import {projectUrl,publishableKey} from './cloud-config.mjs'
export async function cloudIndex({docs,search,prepare}){
  if(!projectUrl||!publishableKey)return null
  const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.8/+esm')
  const client=createClient(projectUrl,publishableKey)
  const root=document.getElementById('cloud')
  root.hidden=false
  const message=root.querySelector('output')
  const button=id=>document.getElementById(id)
  const report=value=>{message.textContent=value}
  const {data,error}=await client.auth.getSession()
  if(error)throw error
  let signedIn=!!data.session
  const updateEvidenceUser=bindEvidenceTest(client)
  const updateOperations=mountTalosOperations(root,async()=> (await client.auth.getSession()).data.session?.access_token)
  function controls(){
    updateOperations(signedIn)
    updateEvidenceUser(signedIn)
    button('login').hidden=signedIn
    button('email').hidden=signedIn
    button('sync').hidden=!signedIn
    button('compare').hidden=!signedIn
    button('logout').hidden=!signedIn
  }
  controls()
  client.auth.onAuthStateChange((_event,session)=>{signedIn=!!session;controls()})
  button('login').onclick=async()=>{
    const {error}=await client.auth.signInWithOtp({email:button('email').value.trim(),options:{
      emailRedirectTo:location.origin+location.pathname,shouldCreateUser:false}})
    report(error?error.message:'Check your email for the sign-in link.')
  }
  button('logout').onclick=async()=>{await client.auth.signOut();report('Signed out.')}
  button('sync').onclick=async()=>{
    const sync=button('sync')
    sync.disabled=true
    try{
      const local=await docs()
      if(!local.length)throw Error('Open this site in the Chrome profile containing your saved documents.')
      const {data:manifest,error}=await client.from('agras_documents').select('doc_id,revision')
      if(error)throw error
      const known=new Map(manifest.map(d=>[d.doc_id,d.revision]))
      let added=0,skipped=0,legacy=0
      for(const [i,doc] of local.entries()){
        report('Syncing '+(i+1)+' of '+local.length+' · '+doc.name)
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['minilm-q8-v1',doc.name,doc.chunks])))
        const revision=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('')
        if(known.get(doc.id)===revision){skipped++;continue}
        // An older local extractor can hold a title-only copy of a cloud-reviewed table.
        if(known.has(doc.id) && (doc.extractorVersion || 1)<3){legacy++;continue}
        const pieces=doc.chunks.flatMap(windowsFor)
        for(let j=0;j<pieces.length;j+=4){
          const batch=pieces.slice(j,j+4)
          const vectors=await embed(batch.map(p=>doc.name+'\n'+p.excerpt))
          batch.forEach((p,k)=>{p.embedding=vectors[k]})
        }
        const {error}=await client.rpc('agras_save',{document_id:doc.id,version_hash:revision,document_title:doc.name,pieces})
        if(error)throw error
        added++
      }
      report(added+' synced · '+skipped+' already current.'+(legacy?' '+legacy+' older local extracts differ. Reimport their PDFs to update them.':''))
    }catch(err){report('Sync paused. '+err.message+' Completed documents are saved.')}finally{sync.disabled=false}
  }
  return async question=>{
    if(!signedIn)return null
    const [vec]=await embed([question])
    const {data,error}=await client.rpc('agras_search',{question,query_vec:vec})
    if(error)throw error
    return rerank(data,question,search,prepare)
  }
}
