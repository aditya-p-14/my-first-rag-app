import test from 'node:test';
import assert from 'node:assert/strict';
import {deliverOne} from '../tools/deliver-zoho.mjs';
import {validateTurn} from '../lib/talos-service.mjs';
const env={TALOS_ZOHO_DELIVERY_ENABLED:'true',TALOS_ZOHO_ACCESS_TOKEN:'fixture',TALOS_SUPABASE_URL:'https://fixture.supabase.co',TALOS_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture',TALOS_ZOHO_LEAD_REFERENCE_FIELD:'Talos_Reference',TALOS_ZOHO_DESK_ORG_ID:'123',TALOS_ZOHO_DESK_DEPARTMENT_ID:'456',TALOS_ZOHO_CRM_SANDBOX:'true'};
test('worker and customer CRM consent default off',async()=>{
  assert.equal(await deliverOne({},()=>assert.fail()),'disabled');
  await assert.rejects(deliverOne({TALOS_ZOHO_DELIVERY_ENABLED:'true'},()=>assert.fail()),/configuration/);
  const req={requestId:'12345678-0000-4000-8000-111111111111',message:'Follow up',handoff:{kind:'support',email:'fixture@example.org',consent:true}};
  assert.equal(validateTurn(req).handoff.crmConsent,undefined);
  assert.throws(()=>validateTurn({...req,handoff:{...req.handoff,crmConsent:'yes'}}));
});
for(const kind of ['lead','support']) test('worker handles '+kind+' once and records provider acceptance',async()=>{
  const calls=[];
  const fake=async(url,options)=>{
    const data=JSON.parse(options.body);calls.push({url,data,options});
    if(data.op==='claim')return Response.json({reference:'abc',kind,email:'fixture@example.org',summary:{issue:'<sample>'}});
    if(data.op==='finish')return Response.json({ok:true});
    return Response.json(kind==='lead'?{data:[{status:'success',details:{id:'789'}}]}:{id:'789'});
  };
  assert.equal(await deliverOne(env,fake),'delivered');
  assert.equal(calls.length,3);assert.equal(calls.at(-1).data.args.remoteId,'789');
  if(kind==='lead') {assert.equal(calls[1].data.data[0].Talos_Reference,'abc');assert.equal(new URL(calls[1].url).hostname,'sandbox.zohoapis.com');}
  else {assert.equal(calls[1].data.contact.email,'fixture@example.org');assert.ok(calls[1].data.description.includes('&lt;sample&gt;'));}
});
test('unconfirmed sends stop for operator review',async()=>{
  const calls=[];
  const fake=async(url,options)=>{
    const body=JSON.parse(options.body);calls.push(body);
    if(body.op==='claim')return Response.json({reference:'abc',kind:'support',email:'fixture@example.org',summary:{}});
    if(body.op==='finish')return Response.json({ok:true});
    throw Error('Lost response');
  };
  assert.equal(await deliverOne(env,fake),'needs_review');assert.equal(calls.length,3);
  assert.deepEqual(calls[2].args,{reference:'abc',status:'needs_review'});
});
