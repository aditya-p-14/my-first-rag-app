import test from 'node:test';
import assert from 'node:assert/strict';
import {createBackend,createHandler} from '../lib/talos/server.mjs';
const env={ENABLE_TALOS_ADMIN:'true',TALOS_SUPABASE_URL:'https://fixture.supabase.co',TALOS_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
const id='11000000-0000-4000-8000-000000000001';
const validDraft={title:'Draft',model:'',firmware:'',error:'',url:'',aliases:[],steps:[{text:'',firstPage:null,lastPage:null}]};
async function call(body){let operation;const handler=createHandler(env,{identify:async()=>id,operation:async(...args)=>{operation=args;return {saved:true};}});const res={setHeader(){},status(code){this.code=code;return this;},json(value){this.value=value;}};await handler({method:'POST',headers:{'content-type':'application/json'},body},res);return {...res,operation};}
test('aircraft approval requires reviewed source and rejects malformed input',async()=>{
 const row={op:'save_aircraft',id:'1',name:'T50',version:'a'.repeat(32),approved:true};
 assert.equal((await call(row)).code,400);
 assert.equal((await call({...row,reviewed:true})).code,200);
 for(const change of [{version:'stale'},{id:1},{approved:'true'},{name:''}])assert.equal((await call({...row,reviewed:true,...change})).code,400);
 assert.equal((await call({...row,approved:false})).code,200);
});
test('support drafts allow incomplete typed fields without publishing',async()=>{
 const result=await call({op:'save_playbook_draft',id,version:0,body:validDraft});
 assert.equal(result.code,200);assert.equal(result.operation[1],'save_playbook_draft');
 for(const change of [{steps:'bad'},{aliases:[42]},{url:{}},{title:''},{steps:[{text:'x',firstPage:-1}]}])assert.equal((await call({op:'save_playbook_draft',id,version:0,body:{...validDraft,...change}})).code,400);
});
test('release operations reach the dedicated RPC and only expose paid gate boolean',async()=>{
 let sent;const backend=createBackend(env,async(url,options)=>{sent={url,body:JSON.parse(options.body)};return Response.json([]);});
 for(const op of ['aircraft','save_aircraft','playbook_drafts','save_playbook_draft','release_status']){await backend.operation(id,op,{});assert.match(sent.url,op.includes('draft')?/talos_staff_draft_workflow$/:/talos_staff_release$/);assert.equal(sent.body.actor,id);}
 const result=await call({op:'release_status'});assert.equal(result.value.paidCallsAuthorized,false);
});
