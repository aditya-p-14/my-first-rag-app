import test from 'node:test'
import assert from 'node:assert/strict'
import {chatErrorMessage} from '../public/talos-chat-error.mjs'

test('chat distinguishes an absent route, disabled handler and database failure', async () => {
  const missing = new Response('Not found', {status:404})
  const disabled = Response.json({error:'Preview disabled'}, {status:404})
  const offline = Response.json({error:'Platform database unavailable'}, {status:503})
  assert.match(await chatErrorMessage(missing), /find the chat API/)
  assert.match(await chatErrorMessage(disabled), /turned off/)
  assert.match(await chatErrorMessage(offline, 'es'), /base de datos/)
})

test('unexpected upstream error details stay out of customer messages', async () => {
  const result = await chatErrorMessage(Response.json({error:'internal exception from upstream'}, {status:503}))
  assert.equal(result, 'Live chat could not complete this request.')
})
