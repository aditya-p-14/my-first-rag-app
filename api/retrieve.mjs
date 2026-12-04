import {projectUrl,publishableKey} from '../public/cloud-config.mjs'
import {createPrivateRetrieval,createRetrieveHandler} from '../lib/private-retrieval.mjs'
import {runTool} from '../lib/talos-tools.mjs'
import {dependencies} from '../lib/talos-service.mjs'

const retrieve=createPrivateRetrieval({projectUrl,publishableKey})
const {rpc}=dependencies()
export default createRetrieveHandler(async(authorization,question,vector)=>{
  const start=Date.now()
  let kind=vector?'owner_hybrid':'owner_keyword', hits=0
  try{
    const rows=await runTool('hybrid_retrieval',{question,vector},{retrieve,authorization})
    hits=rows.length
    return rows
  }catch(error){kind=error.status===403?'owner_access_denied':'owner_retrieval_failed';throw error}
  finally{
    if(process.env.TALOS_CORE_ENABLED==='true' && process.env.TALOS_SERVICE_KEY){
      await rpc('metric',{kind,hits,ms:Date.now()-start}).catch(()=>{})
    }
  }
})
