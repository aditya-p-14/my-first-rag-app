// One explicit invocation claims at most one consented handoff. The chat never calls this worker.
import {pathToFileURL} from 'node:url';

const digits = value => typeof value === 'string' && /^[0-9]{1,30}$/.test(value);
const escapeHtml = value => value.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));

export async function deliverOne(env, request=fetch) {
  if (env.TALOS_ZOHO_DELIVERY_ENABLED !== 'true') return 'disabled';
  if (!env.TALOS_ZOHO_ACCESS_TOKEN || !env.TALOS_SUPABASE_SERVICE_ROLE_KEY ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.TALOS_SUPABASE_URL || '') ||
      !digits(env.TALOS_ZOHO_DESK_ORG_ID) || !digits(env.TALOS_ZOHO_DESK_DEPARTMENT_ID) ||
      !/^[A-Za-z][A-Za-z0-9_]{0,90}$/.test(env.TALOS_ZOHO_LEAD_REFERENCE_FIELD || '')) throw Error('Incomplete Zoho worker configuration');

  async function post(url,headers,body) {
    const res = await request(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},
      body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});
    if (!res.ok) throw Error('Service rejected request');
    return res.json();
  }
  const key=env.TALOS_SUPABASE_SERVICE_ROLE_KEY;
  const dbHeaders={apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key})};
  const rpc=(op,args)=>post(env.TALOS_SUPABASE_URL+'/rest/v1/rpc/talos_zoho_delivery',dbHeaders,{op,args});
  const job=await rpc('claim',{});
  if (!job) return 'empty';

  let remoteId;
  try {
    const headers={Authorization:'Zoho-oauthtoken '+env.TALOS_ZOHO_ACCESS_TOKEN};
    const description='Talos follow-up '+job.reference+'\n'+JSON.stringify(job.summary,null,2);
    if (job.kind==='lead') {
      const field=env.TALOS_ZOHO_LEAD_REFERENCE_FIELD;
      const crm=env.TALOS_ZOHO_CRM_SANDBOX==='true'?'sandbox.zohoapis.com':'www.zohoapis.com';
      const result=await post('https://'+crm+'/crm/v8/Leads/upsert',headers,{
        data:[{[field]:job.reference,Email:job.email,Last_Name:job.email,Description:description}],
        duplicate_check_fields:[field],trigger:[]
      });
      if(result.data?.[0]?.status==='success') remoteId=result.data[0].details?.id;
    } else if(job.kind==='support') {
      const result=await post('https://desk.zoho.com/api/v1/tickets',{...headers,orgId:env.TALOS_ZOHO_DESK_ORG_ID},{
        subject:'Talos support request '+job.reference,departmentId:env.TALOS_ZOHO_DESK_DEPARTMENT_ID,
        contact:{email:job.email,lastName:job.email},description:escapeHtml(description).replaceAll('\n','<br>')
      });
      remoteId=result.id;
    }
    if (!digits(remoteId)) throw Error('Provider result needs verification');
  } catch {
    await rpc('finish',{reference:job.reference,status:'needs_review'});
    return 'needs_review';
  }
  await rpc('finish',{reference:job.reference,status:'delivered',remoteId});
  return 'delivered';
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try { console.log(await deliverOne(process.env)); }
  catch { console.error('Delivery could not be confirmed. Check the outbox before retrying.'); process.exitCode=1; }
}
