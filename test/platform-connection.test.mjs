import test from 'node:test'
import assert from 'node:assert/strict'
import {dependencies} from '../lib/talos-service.mjs'

test('core and staff can share a staging project and modern Supabase credentials', async () => {
  const calls=[]
  const env={
    TALOS_SUPABASE_URL:'https://staging.example.invalid',
    TALOS_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',
    TALOS_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'
  }
  const client=dependencies(env,async (url,options)=>{
    calls.push({url,headers:options.headers})
    return {ok:true,json:async()=>({id:'staff-fixture'})}
  })
  await client.rpc('resume',{})
  await client.user('Bearer customer-token')
  assert.equal(calls[0].url.origin,env.TALOS_SUPABASE_URL)
  assert.equal(calls[0].headers.apikey,env.TALOS_SUPABASE_SERVICE_ROLE_KEY)
  assert.equal(calls[0].headers.Authorization,undefined)
  assert.equal(calls[1].headers.Authorization,'Bearer customer-token')
  assert.equal(calls[1].headers.apikey,env.TALOS_SUPABASE_PUBLISHABLE_KEY)
})

test('legacy core configuration keeps its JWT authorization header', async () => {
  const client=dependencies({TALOS_SERVICE_KEY:'fixture.jwt.value'},async (url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer fixture.jwt.value')
    return {ok:true,json:async()=>({ok:true})}
  })
  assert.deepEqual(await client.rpc('resume',{}),{ok:true})
})


test('production alpha uses the Talos CB integration without opening other projects', async () => {
  const {alphaEnvironment} = await import('../lib/talos-alpha.mjs');
  const {projectUrl} = await import('../public/cloud-config.mjs');
  const env = {VERCEL_ENV:'production',SUPABASE_URL:projectUrl,
    SUPABASE_SECRET_KEY:'sb_secret_fixture',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture'};
  const alpha = alphaEnvironment(env);
  assert.equal(alpha.TALOS_CORE_ENABLED,'true');
  assert.equal(alpha.ENABLE_TALOS_ADMIN,'true');
  assert.equal(alpha.TALOS_SUPABASE_URL,projectUrl);
  assert.ok(alpha.TALOS_SESSION_SECRET.length >= 32);
  assert.notEqual(alpha.TALOS_SESSION_SECRET,env.SUPABASE_SECRET_KEY);
  assert.equal(alphaEnvironment({...env,TALOS_ALPHA_ENABLED:'false'}).TALOS_CORE_ENABLED,undefined);
  assert.equal(alphaEnvironment({...env,SUPABASE_URL:'https://different.supabase.co'}).TALOS_CORE_ENABLED,undefined);
});
