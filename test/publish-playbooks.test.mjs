import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createCoreHandler} from '../lib/talos-service.mjs';
import {createHandler} from '../lib/talos/server.mjs';
const book={id:'staff-'+randomUUID()+'-v3',model:'T55',firmware:'1.2',error:'fixture display warning',title:'Fixture source',url:'https://talosdrones.com/pages/fixture',steps:[{text:'Reviewed fixture text.',firstPage:1,lastPage:2}]};
async function ask(publishedBooks,legacy=[],enabled=true,warning='fixture display warning'){
  let result;
  const handler=createCoreHandler({env:{TALOS_CORE_ENABLED:'true',TALOS_SESSION_SECRET:'a'.repeat(64),TALOS_APPROVED_PLAYBOOKS:JSON.stringify(legacy)},user:async()=>null,rpc:async op=>op==='begin'?{status:'ok',state:{},publishedBooks,controls:{playbook_lookup:enabled}}:{status:'ok'}});
  await handler({method:'POST',headers:{'content-type':'application/json','x-talos-session':'a'.repeat(64)},body:{message:'T55 '+warning+' firmware 1.2',requestId:randomUUID()}},{setHeader(){},status(code){assert.equal(code,200);return this},json(value){result=value}});
  return result;
}
test('published steps reach the widget with public page range; revoked and disabled lookups withhold steps',async()=>{
  const r=await ask([book]);assert.equal(r.components[0].items[0],book.steps[0].text);assert.equal(r.citations[0].label,'Fixture source, pp. 1–2');assert.equal(r.citations[0].url,book.url);
  for(const result of [await ask([]),await ask([book],[book],false)])assert.equal(result.components.some(c=>c.type==='checklist'),false);
});
test('legacy books still match; overlapping legacy and managed books request a technician',async()=>{
  assert.equal((await ask([], [book])).components[0].type,'checklist');
  const result=await ask([book],[{...book,id:'legacy'}]);
  assert.match(result.content,/more than one/i);assert.equal(result.components.some(c=>c.type==='checklist'),false);
});
test('staff handler rejects malformed publication before dispatch and supplies only verified identity',async()=>{
  const calls=[]; const actor=randomUUID();const h=createHandler({ENABLE_TALOS_ADMIN:'true'},{identify:async()=>actor,operation:async(...args)=>{calls.push(args);return {ok:true}}});
  async function post(body){let code;await h({method:'POST',headers:{'content-type':'application/json'},body},{setHeader(){},status(c){code=c;return this},json(){}});return code;}
  const {id,...body}=book;const input={id:randomUUID(),op:'publish_playbook',revision:0,reviewed:true,body,actor:'forged'};
  assert.equal(await post({...input,body:{...body,url:'https://example.org/private'}}),400);
  assert.equal(await post({...input,reviewed:false}),400);assert.equal(calls.length,0);
  assert.equal(await post(input),200);assert.equal(calls[0][0],actor);assert.equal(calls[0][2].actor,undefined);
});

test('staff-authored warning aliases and codes reach the production matcher',async()=>{
  const published={...book,aliases:['display fixture code','DISP-55']};
  for(const warning of ['display fixture code','DISP-55']){
    const result=await ask([published],[],true,warning);assert.equal(result.components[0].type,'checklist');
    assert.equal(result.citations[0].label,'Fixture source, pp. 1–2');
  }
});
