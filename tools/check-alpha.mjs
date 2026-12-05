// Read-only deployment checks. Does not submit chat, change data, or call AI providers.
import {pathToFileURL} from 'node:url';
export async function checkAlpha(origin,request=fetch){
 const base=new URL(origin);
 if(!['https:','http:'].includes(base.protocol)||base.username||base.password)throw Error('Use an HTTP(S) application URL without credentials');
 const checks=[
  ['Chatbot page','/assistant.html',200,'Talos'],
  ['Management page','/admin/',200,'Talos',null,{'x-frame-options':'SAMEORIGIN','x-content-type-options':'nosniff'}],
  ['Manuals screen','/admin/documents.html',200,'Manuals'],
  ['Console script','/admin/console.mjs',200,'Live chatbot controls'],
  ['Chat requires POST','/api/core',405],
  ['Staff runtime rejects unsigned callers','/api/talos-admin',401,null,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'runtime'})}],
 ];
 const results=[];
 for(const [name,path,status,contains,options,headers] of checks){
   try{const res=await request(new URL(path,base),{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
     const body=contains?await res.text():'';
     results.push({name,pass:res.status===status&&(!contains||body.includes(contains))&&Object.entries(headers||{}).every(([key,value])=>res.headers.get(key)===value),status:res.status});
   }catch{results.push({name,pass:false,error:'Request failed or timed out'});}
 }
 return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const results=await checkAlpha(process.argv[2]||'https://agras-support-demo.vercel.app');for(const row of results)console.log((row.pass?'PASS':'FAIL')+' '+row.name+(row.status?' ('+row.status+')':''));process.exitCode=results.every(r=>r.pass)?0:1;}
 catch(error){console.error(error.message);process.exitCode=1;}
}
