import test from 'node:test';
import assert from 'node:assert/strict';
import {createHandler,createBackend} from '../lib/talos/server.mjs';
import {createCoreHandler,dependencies} from '../lib/talos-service.mjs';
const env={ENABLE_TALOS_ADMIN:'true',TALOS_SUPABASE_URL:'https://fixture.supabase.co',TALOS_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
const controls={assistant_paused:false,model_selection:false,playbook_lookup:true,sales_capture:true,support_capture:true};
const valid={op:'save_runtime',version:'a'.repeat(32),reason:'Reviewed update',capMicros:25000000,modelEnabled:false,controls};
const response=()=>({setHeader(){},status(code){this.code=code;return this;},json(value){this.value=value;}});
async function call(body){let operation;const res=response();await createHandler(env,{identify:async()=> 'actor',operation:async(...args)=>{operation=args;return {};}})({method:'POST',headers:{'content-type':'application/json'},body},res);return {...res,operation};}
test('live settings require bounded values, a reason and complete known controls',async()=>{
 assert.equal((await call(valid)).code,200);
 for(const change of [{modelEnabled:true},{reason:''},{capMicros:-1},{capMicros:1.2},{capMicros:100000001},{version:''},{controls:{...controls,unknown:true}},{controls:{assistant_paused:true}}])assert.equal((await call({...valid,...change})).code,400);
 const result=await call({op:'runtime'});assert.equal(result.value.paidCallsAuthorized,false);assert.equal(result.value.providerConfigured,false);
});
test('runtime requests use the staff-authorized endpoint',async()=>{
 let target;const b=createBackend(env,async(url)=>{target=url;return Response.json({});});await b.operation('actor','runtime',{});assert.match(target,/talos_staff_runtime$/);
});
test('pause stops a turn before tools, reservations, or providers run',async()=>{
 const calls=[];const handler=createCoreHandler({env:{TALOS_CORE_ENABLED:'true',TALOS_SESSION_SECRET:'x'.repeat(32)},user:async()=>null,rpc:async(op)=>{calls.push(op);return {status:'paused'};},catalog:async()=>assert.fail('catalog contacted'),providerFactory:()=>assert.fail('provider contacted')});
 const res=response();await handler({method:'POST',headers:{'content-type':'application/json','x-talos-session':'a'.repeat(64)},body:{message:'Compare drones',requestId:'ab583fe1-53db-4756-b4ef-6bf829100911'}},res);
 assert.equal(res.code,503);assert.match(res.value.error,/paused/);assert.deepEqual(calls,['begin']);
});
test('production dependency routes new turns through the atomic pause gate',async()=>{
 let sent;const deps=dependencies({...env,TALOS_SERVICE_KEY:'sb_secret_fixture'},async(url,options)=>{sent={url:String(url),body:JSON.parse(options.body)};return Response.json({status:'paused'});});
 await deps.rpc('begin',{sid:'fixture'});assert.match(sent.url,/talos_chat_begin$/);assert.deepEqual(sent.body,{args:{sid:'fixture'}});
 await deps.rpc('resume',{sid:'fixture'});assert.match(sent.url,/talos_core_rpc$/);
});
test('draft lifecycle requires versions and explicit review before publication',async()=>{
 const draft={id:'13000000-0000-4000-8000-000000000001',version:1};
 assert.equal((await call({op:'archive_playbook_draft',...draft,archived:true})).code,200);
 assert.equal((await call({op:'archive_playbook_draft',...draft,archived:'true'})).code,400);
 assert.equal((await call({op:'publish_draft',...draft,revision:0,reviewed:false,body:{}})).code,400);
 assert.equal((await call({op:'publish_draft',...draft,revision:0,reviewed:true,body:{url:'https://example.org'}})).code,400);
});
