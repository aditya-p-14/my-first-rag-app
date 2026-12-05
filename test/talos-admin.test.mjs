import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackend,createHandler,RequestError} from '../lib/talos/server.mjs';
import {validate,forecast,isSection} from '../lib/talos/modules.mjs';
import {compare} from '../public/admin/playground.mjs';

const env = {ENABLE_TALOS_ADMIN:'true', TALOS_SUPABASE_URL:'https://staging-ref.supabase.co', TALOS_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_test'};
const id = 'abc00000-0000-4000-8000-000000000000';
function response() {
  return {
    headers:{},
    setHeader(name,value) { this.headers[name]=value; },
    status(code) { this.code=code; return this; },
    json(value) { this.value=value; },
  };
}
const post = (body,headers={}) => ({method:'POST',headers:{'content-type':'application/json',...headers},body});

test('disabled and production environments reject access before auth or RPC',async ()=>{
  for (const guards of [{},{...env,VERCEL_ENV:'production'}]) {
    const res=response();
    await createHandler(guards,{})(post({op:'bootstrap'}),res);
    assert.equal(res.code,404);
    assert.equal(res.headers['Cache-Control'],'no-store');
  }
});
test('staff auth checks the bearer upstream before trusting AAL and identity',async ()=>{
  const jwt = (aal,sub=id) => 'header.'+Buffer.from(JSON.stringify({sub,aal,role:'authenticated'})).toString('base64url')+'.signature';
  let sent;
  const backend = createBackend(env,async (url,options)=>{
    sent = {url,authorization:options.headers.Authorization};
    return Response.json({id,is_anonymous:false});
  });
  assert.equal(await backend.identify('Bearer '+jwt('aal2')),id);
  assert.equal(sent.url,env.TALOS_SUPABASE_URL+'/auth/v1/user');
  assert.equal(sent.authorization,'Bearer '+jwt('aal2'));
  await assert.rejects(backend.identify('Bearer '+jwt('aal1')), {status:403});
  await assert.rejects(backend.identify('Bearer '+jwt('aal2','wrong')), {status:403});
  await assert.rejects(backend.identify(''), {status:401});
  const invalid = createBackend(env,async ()=>new Response(null,{status:401}));
  await assert.rejects(invalid.identify('Bearer '+jwt('aal2')), {status:401});
  const live = createBackend({...env,TALOS_SUPABASE_URL:'https://tmbulcgnmktskzycqfyl.supabase.co'},async ()=>assert.fail('contacted live Supabase'));
  await assert.rejects(live.previewAllowed(),{status:503});
});
test('Talos CB staff access requires preview and explicit opt-in',async ()=>{
  const cb = {...env,TALOS_SUPABASE_URL:'https://tmbulcgnmktskzycqfyl.supabase.co',
    TALOS_ALLOW_CB_ADMIN_PREVIEW:'true',TALOS_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'};
  for (const [overrides,expected] of [
    [{VERCEL_ENV:'preview'},200],
    [{VERCEL_ENV:'preview',TALOS_ALLOW_CB_ADMIN_PREVIEW:'false'},503],
    [{VERCEL_ENV:'development'},503],
    [{VERCEL_ENV:'production'},404]
  ]) {
    const res=response();
    await createHandler({...cb,...overrides})(post({op:'auth-config'}),res);
    assert.equal(res.code,expected);
    if (expected===200) assert.deepEqual(res.value,{url:cb.TALOS_SUPABASE_URL,key:cb.TALOS_SUPABASE_PUBLISHABLE_KEY,requireMfa:true});
  }
});
test('auth config refuses to expose backend secrets',async ()=>{
  const result = response();
  await createHandler({...env,TALOS_SUPABASE_PUBLISHABLE_KEY:env.TALOS_SUPABASE_SERVICE_ROLE_KEY},{})(post({op:'auth-config'}),result);
  assert.equal(result.code,503);
  assert.doesNotMatch(JSON.stringify(result.value),/sb_secret/);
});
test('invalid writes stop before the RPC and verified identity cannot be supplied by clients',async ()=>{
  const calls=[];
  const backend={
    identify:async ()=>id,
    operation:async (...args)=>{calls.push(args);return {id};},
  };
  const handler=createHandler(env,backend);
  const body={op:'save',section:'emergency',version:0,data:{paused:true,reason:'Test incident'}};
  const bad=response();
  await handler(post({...body,data:{...body.data,extra:true}}),bad);
  assert.equal(bad.code,400);
  assert.deepEqual(calls,[]);
  const good=response();
  await handler(post({...body,actor:'forged'}),good);
  assert.equal(good.code,200);
  assert.deepEqual(calls,[[id,'save',{section:'emergency',id:null,version:0,data:body.data}]]);
});
test('backend permission failures produce a clean authorization response',async ()=>{
  const res=response();
  const handler=createHandler(env,{identify:async ()=>id, operation:async ()=>{throw new RequestError(403,'Staff permission required');}});
  await handler(post({op:'security'}),res);
  assert.equal(res.code,403);
});
test('validates configuration bounds and calculates cost projections',()=>{
  assert.equal(isSection('toString'),false);
  assert.throws(()=>validate('models',{title:'Test',routing:'hybrid',temperature:2,evidence:true,escalation:true}));
  assert.throws(()=>validate('models',{title:'Test',routing:'hybrid',passages:2.5,evidence:true,escalation:true}));
  assert.deepEqual(forecast(validate('costs',{title:'Budget',budget:50,volume:2000,unit:0.01})),{
    spend:20,remaining:30,utilization:40,capacity:5000,
  });
  assert.equal(forecast({budget:50,volume:2000,unit:0}).capacity,null);
});
test('playground returns deterministic demo passages and no results for unrelated input',()=>{
  assert.equal(compare('support warning firmware')[0][0].id,'DEMO-1');
  assert.deepEqual(compare('unrelated'),[[],[]]);
});

test('first staff setup uses the verified caller and requires confirmation to activate',async ()=>{
  const calls=[];
  const handler=createHandler(env,{
    identify:async ()=>id,
    firstStaff:async (...args)=>{calls.push(args);return true;}
  });
  for (const [body,status] of [
    [{op:'first_staff_status'},200],
    [{op:'create_first_staff',actor:'forged'},400],
    [{op:'create_first_staff',actor:'forged',confirm:true},200]
  ]) {
    const res=response();
    await handler(post(body),res);
    assert.equal(res.code,status);
  }
  assert.deepEqual(calls,[[id,false],[id,true]]);
});

test('connected alpha accepts verified password sessions and can restore MFA',async ()=>{
  const alpha={...env,VERCEL_ENV:'production',TALOS_ALPHA_CONNECTED:'true',TALOS_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'};
  const token=(claims)=>'header.'+Buffer.from(JSON.stringify({sub:id,role:'authenticated',aal:'aal1',...claims})).toString('base64url')+'.signature';
  const request=async()=>Response.json({id,is_anonymous:false});
  assert.equal(await createBackend(alpha,request).identify('Bearer '+token({})),id);
  for (const claims of [{aal:'unknown'},{sub:'wrong'},{role:'anon'}]) {
    await assert.rejects(createBackend(alpha,request).identify('Bearer '+token(claims)),{status:403});
  }
  await assert.rejects(createBackend({...alpha,TALOS_REQUIRE_STAFF_MFA:'true'},request).identify('Bearer '+token({})),{status:403});
  await assert.rejects(createBackend(alpha,async()=>new Response(null,{status:401})).identify('Bearer '+token({})),{status:401});
  for (const [extra,required] of [[{},false],[{TALOS_REQUIRE_STAFF_MFA:'true'},true]]) {
    const res=response();
    await createHandler({...alpha,...extra},{})(post({op:'auth-config'}),res);
    assert.equal(res.value.requireMfa,required);
  }
});
