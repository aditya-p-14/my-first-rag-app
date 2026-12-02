import test from 'node:test'
import assert from 'node:assert/strict'
import { createPrivateRetrieval, createRetrieveHandler } from '../lib/private-retrieval.mjs'

const auth = 'Bearer test-session'
const question = 'How do I find the instructions?'
function run(fetchImpl, options = {}) {
  const retrieve = createPrivateRetrieval({ fetchImpl, projectUrl: 'https://unit.test', publishableKey: 'test-public' })
  const req = { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' },
    body: { question }, ...options }
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v },
    status(n) { this.code = n; return this }, json(data) { this.data = data; return this } }
  return createRetrieveHandler(retrieve)(req, res)
}
test('missing user bearer is denied before any upstream call', async () => {
  let calls = 0
  const res = await run(() => { calls++ }, { headers: { 'content-type': 'application/json' } })
  assert.equal(calls, 0)
  assert.equal(res.code, 401)
  assert.equal(res.headers['Cache-Control'], 'private, no-store')
})
test('invalid bearer is denied before database search', async () => {
  const calls = []
  const res = await run(async url => { calls.push(url.pathname); return Response.json({ token: auth }, { status: 401 }) })
  assert.deepEqual(calls, ['/auth/v1/user'])
  assert.equal(res.code, 401)
  assert.ok(!JSON.stringify(res.data).includes(auth))
})
test('valid non-owner is denied by the owner-only RPC, with no debug data', async () => {
  const res = await run(async url => url.pathname === '/auth/v1/user' ? Response.json({ id: 'another-user' }) :
    Response.json({ message: 'database debug detail' }, { status: 403 }))
  assert.equal(res.code, 403)
  assert.deepEqual(res.data, { error: 'This account cannot access this index.' })
})
test('owner search forwards only the user session and fixed RPC arguments', async () => {
  const evidence = { id: 'fixture', name: 'Guide', loc: 'Page 1', text: 'An example passage.', score: 0.04 }
  const vector = Array(384).fill(0.05)
  const calls = []
  const res = await run(async (url, init) => {
    calls.push(url.pathname)
    assert.equal(init.headers.Authorization, auth)
    assert.equal(init.headers.apikey, 'test-public')
    assert.equal(init.redirect, 'error')
    if (url.pathname === '/auth/v1/user') return Response.json({ id: 'owner' })
    assert.deepEqual(JSON.parse(init.body), { question, query_vec: vector, match_count: 6 })
    return Response.json([{ ...evidence, owner_id: 'not-returned' }])
  }, { body: { question, queryEmbedding: vector, corpus_owner: 'ignored', match_count: 100 } })
  assert.deepEqual(calls, ['/auth/v1/user', '/rest/v1/rpc/agras_ai_search'])
  assert.deepEqual(res.data, { mode: 'hybrid', passages: [evidence] })
  assert.equal(res.headers.Vary, 'Authorization')
})
test('keyword mode accepts zero hits', async () => {
  const res = await run(async url => Response.json(url.pathname.endsWith('/user') ? { id: 'owner' } : []))
  assert.deepEqual(res.data, { mode: 'keyword', passages: [] })
})
